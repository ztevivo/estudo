import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Atualizado em 17/set/2026 — ver nota em gerar-gabarito-comentado/route.ts:
// os modelos antigos foram desligados/descontinuados pelo Google.

const FONTE_NOME = 'gemini';
const FONTE_TIPO_DADO = 'sugestao_topico_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

/** Sugerir Tópico com IA — pedido em 16/set/2026,
 *  complemento do "Gerar com IA" que já existe pro gabarito comentado.
 *  Monta a lista de caminhos REAIS já cadastrados e pede pra IA
 *  escolher um deles — nunca inventar um tópico novo. Só devolve a
 *  sugestão — nada é salvo até o usuário confirmar no formulário. */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A sugestão por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { questaoId, cargoId } = await req.json();
  if (!questaoId) {
    return NextResponse.json({ ok: false, motivo: 'Questão não informada.' }, { status: 400 });
  }

  const { data: questao, error: errQuestao } = await supabaseAdmin.from('estudo_questao').select('enunciado, owner_id').eq('id', questaoId).maybeSingle();
  if (errQuestao || !questao) {
    return NextResponse.json({ ok: false, motivo: 'Questão não encontrada.' }, { status: 404 });
  }

  let itensQuery = supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto').eq('owner_id', questao.owner_id);
  itensQuery = cargoId ? itensQuery.eq('cargo_id', cargoId) : itensQuery.is('cargo_id', null);
  const { data: itens } = await itensQuery;

  if (!itens || itens.length === 0) {
    return NextResponse.json({ ok: false, motivo: 'Não tem nenhum tópico de conteúdo programático cadastrado ainda pra sugerir.' }, { status: 400 });
  }

  const porId = new Map(itens.map((i) => [i.id as string, i]));
  const caminho = (id: string): string => {
    const item = porId.get(id);
    if (!item) return '';
    const pai = item.parent_id ? caminho(item.parent_id as string) : '';
    return pai ? `${pai} > ${item.texto}` : (item.texto as string);
  };
  const idsComFilho = new Set(itens.filter((i) => i.parent_id).map((i) => i.parent_id as string));
  const folhas = itens.filter((i) => !idsComFilho.has(i.id as string));
  const opcoes = folhas.map((f) => ({ id: f.id as string, caminho: caminho(f.id as string) }));

  const prompt = `Você é um professor especialista em concursos públicos brasileiros. Dado o enunciado de uma questão, escolha qual dos tópicos abaixo é o mais adequado.

Enunciado: ${questao.enunciado}

Tópicos disponíveis (responda com o NÚMERO exato de um deles):
${opcoes.map((o, i) => `${i + 1}. ${o.caminho}`).join('\n')}

Se algum bater com confiança razoável, responda SÓ com o número, sem mais nada.
Se NENHUM bater bem, essa questão provavelmente cobra um assunto que não está no edital cadastrado. Nesse caso, responda EXATAMENTE no formato "NOVO: <nome curto do assunto>" (até 6 palavras, sem mais texto).`;


  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.sugerir-topico', rota: 'sugerir-topico', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoResposta = r.texto.trim();

      // Resposta no formato "NOVO: <nome>" — pedido em
      // 17/set/2026: quando nenhum tópico já cadastrado bate, cria um
      // novo automaticamente, mas MARCADO como fora do edital
      // original — pra deixar bem claro pro usuário que esse assunto
      // não fazia parte do conteúdo programático que ele cadastrou.
      const matchNovo = textoResposta.match(/^NOVO:\s*(.+)$/i);
      if (matchNovo) {
        const nomeNovoTopico = matchNovo[1].trim().slice(0, 120);
        if (!nomeNovoTopico) {
          await registrarResultado(true);
          return NextResponse.json({ ok: true, sugestao: null, motivo: 'A IA não encontrou um tópico com confiança suficiente pra essa questão.' });
        }

        // Acha (ou cria) o agrupador "Fora do Edital" — pra não
        // espalhar itens novos direto na raiz da árvore.
        let grupoQuery = supabaseAdmin.from('estudo_conteudo_programatico').select('id').eq('owner_id', questao.owner_id).is('parent_id', null).ilike('texto', 'Fora do Edital');
        grupoQuery = cargoId ? grupoQuery.eq('cargo_id', cargoId) : grupoQuery.is('cargo_id', null);
        const { data: grupoExistente } = await grupoQuery.maybeSingle();

        let grupoId = grupoExistente?.id as string | undefined;
        if (!grupoId) {
          // BUG_RLS_RETURNING (corrigido 25/set/2026): id gerado aqui, insert sem .select().
          const grupoCriado = { id: crypto.randomUUID() };
          const { error: errGrupo } = await supabaseAdmin
            .from('estudo_conteudo_programatico')
            .insert([{ id: grupoCriado.id, owner_id: questao.owner_id, cargo_id: cargoId || null, parent_id: null, texto: 'Fora do Edital', fora_do_edital: true }]);
          if (errGrupo) {
            console.error('Error criando agrupador "Fora do Edital":', errGrupo);
            await registrarResultado(false);
            return NextResponse.json({ ok: false, motivo: 'Não deu pra criar o tópico agora. Tenta de novo em instantes.' }, { status: 500 });
          }
          grupoId = grupoCriado.id;
        }

        const novoTopico = { id: crypto.randomUUID() };
        const { error: errNovo } = await supabaseAdmin
          .from('estudo_conteudo_programatico')
          .insert([{ id: novoTopico.id, owner_id: questao.owner_id, cargo_id: cargoId || null, parent_id: grupoId, texto: nomeNovoTopico, fora_do_edital: true }]);
        if (errNovo) {
          console.error('Error criando novo tópico fora do edital:', errNovo);
          await registrarResultado(false);
          return NextResponse.json({ ok: false, motivo: 'Não deu pra criar o tópico agora. Tenta de novo em instantes.' }, { status: 500 });
        }

        await registrarResultado(true);
        return NextResponse.json({
          ok: true,
          sugestao: { topicoId: novoTopico.id, caminho: `Fora do Edital > ${nomeNovoTopico}`, foraDoEdital: true },
        });
      }

      const numero = parseInt(textoResposta.match(/\d+/)?.[0] || '', 10);
      if (!numero || numero < 1 || numero > opcoes.length) {
        await registrarResultado(true);
        return NextResponse.json({ ok: true, sugestao: null, motivo: 'A IA não encontrou um tópico com confiança suficiente pra essa questão.' });
      }

      await registrarResultado(true);
      const escolhido = opcoes[numero - 1];
      return NextResponse.json({ ok: true, sugestao: { topicoId: escolhido.id, caminho: escolhido.caminho, foraDoEdital: false } });
    }
  } catch (error) {
    console.error('Error chamando a API do Gemini (sugerir tópico):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
