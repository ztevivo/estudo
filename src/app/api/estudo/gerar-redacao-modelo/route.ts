import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva, regrasParaPrompt, MODALIDADE_LABEL } from '@/lib/estudo/contextoDiscursiva';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);


const FONTE_NOME = 'gemini';
const VERSAO = '2026-09-23.regras-edital';
const FONTE_TIPO_DADO = 'redacao_modelo_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

/** Gerar Redação Modelo por IA — pedido em 23/set/2026.
 *  IMPORTANTE: essa redação é sempre uma SUGESTÃO da IA pra fins de
 *  estudo — nunca deve ser apresentada como gabarito oficial da
 *  banca (isso é o "Espelho da Banca", que o usuário mesmo anexa
 *  quando encontra o documento real). O texto gerado aqui é só uma
 *  referência de estrutura/argumentação. */
export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A geração de redação modelo por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { temaId } = await req.json();
  if (!temaId) {
    return NextResponse.json({ ok: false, motivo: 'Tema não informado.' }, { status: 400 });
  }

  const { data: tema, error: errTema } = await supabaseAdmin.from('estudo_fase_tema').select('*, estudo_fase(cargo_id)').eq('id', temaId).maybeSingle();
  if (errTema || !tema) {
    return NextResponse.json({ ok: false, motivo: 'Tema não encontrado.' }, { status: 404 });
  }

  const cargoId = tema.estudo_fase?.cargo_id;
  const { data: cargo } = cargoId ? await supabaseAdmin.from('estudo_cargo').select('nome_cargo, concurso_id').eq('id', cargoId).maybeSingle() : { data: null };
  const { data: concurso } = cargo ? await supabaseAdmin.from('estudo_concurso').select('banca').eq('id', cargo.concurso_id).maybeSingle() : { data: null };

  const regras = tema.fase_id ? await carregarRegrasDiscursiva(supabaseAdmin, tema.fase_id, tema.item_id || null) : null;
  const cfg = regras?.efetiva || null;

  let prompt = '';
  if (!cfg) {
    // Sem regras do edital cadastradas: prompt ORIGINAL, sem mudança.
    prompt = `Você é um professor especialista em redação dissertativo-argumentativa de concursos públicos brasileiros${concurso?.banca ? `, familiarizado com o estilo da banca ${concurso.banca}` : ''}.\n\n`;
    prompt += `Escreva uma redação MODELO (referência de estudo, não gabarito oficial) sobre o tema: "${tema.titulo}"\n`;
    if (tema.area) prompt += `Área: ${tema.area}\n`;
    if (tema.observacao) prompt += `Contexto/observação: ${tema.observacao}\n`;
    prompt += `\nEstrutura dissertativa-argumentativa clássica (introdução, desenvolvimento com 2-3 parágrafos, conclusão com proposta de intervenção quando fizer sentido pro tema). Escreva o texto completo, pronto pra servir de referência de estrutura e argumentação — não inclua nenhum comentário sobre o que você está fazendo, só o texto da redação em si.`;
  } else {
    // 23/set/2026: com regras do edital, o modelo segue a estrutura, o
    // limite de linhas e a modalidade DESTE concurso — sem impor padrão
    // de outro exame (ex.: proposta de intervenção do ENEM) quando o
    // edital não pede.
    prompt = `Você é um professor especialista em provas discursivas de concursos públicos brasileiros${regras!.banca ? `, familiarizado com o estilo da banca ${regras!.banca}` : ''}.\n\n`;
    prompt += regrasParaPrompt(regras!);
    prompt += `\nEscreva um texto MODELO (referência de estudo, não gabarito oficial) na modalidade "${MODALIDADE_LABEL[cfg.modalidade]}" sobre: "${tema.titulo}"\n`;
    if (tema.enunciado) prompt += `Enunciado/caso/textos de apoio, como a banca apresentou:\n"""\n${tema.enunciado}\n"""\n`;
    if (tema.area) prompt += `Área/eixo: ${tema.area}\n`;
    if (tema.observacao) prompt += `Contexto/observação: ${tema.observacao}\n`;
    if (tema.contexto_ia) prompt += `Contexto do tema: ${tema.contexto_ia}\n`;
    if (tema.espelho_texto) prompt += `\nEspelho real da banca para este tema (siga o que ele valoriza):\n"""\n${tema.espelho_texto}\n"""\n`;
    prompt += `\nSiga exatamente a estrutura e o tipo de texto exigidos acima, sem acrescentar partes que o edital não pede.`;
    if (cfg.linhas_max != null) prompt += ` O texto precisa caber em no máximo ${cfg.linhas_max} linhas manuscritas${cfg.linhas_min != null ? ` e ocupar pelo menos ${cfg.linhas_min}` : ''} — seja proporcional a isso (uma linha manuscrita de folha de prova comporta bem menos texto que uma linha digitada).`;
    prompt += ` Escreva o texto completo, sem nenhum comentário sobre o que você está fazendo, só o texto em si.`;
  }

  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.gerar-redacao-modelo', rota: 'gerar-redacao-modelo', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoGerado: string = r.texto;

      if (!textoGerado) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não conseguiu gerar uma redação modelo agora.' }, { status: 502 });
      }

      // BUG_RLS_RETURNING: id gerado aqui e insert SEM .select() encadeado.
      const agora = new Date().toISOString();
      const salva = { id: crypto.randomUUID(), tema_id: temaId, texto: textoGerado, gerado_em: agora, created_at: agora };
      const { error: errInsert } = await supabaseAdmin.from('estudo_fase_tema_redacao_modelo').insert([salva]);
      if (errInsert) {
        console.error('Erro salvando redação modelo:', errInsert);
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA gerou o texto, mas não deu pra salvar agora.' }, { status: 500 });
      }

      await registrarResultado(true);
      return NextResponse.json({ ok: true, versao: VERSAO, redacaoModelo: salva });
    }

  } catch (error) {
    console.error('Error chamando a API do Gemini (redação modelo):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
