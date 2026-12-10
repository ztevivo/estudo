import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini } from '@/lib/ia/gemini';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Corrigido em 16/set/2026: o Gemini estava devolvendo 404 pra TODAS
// as chamadas de gabarito comentado. Investigado — é um bug conhecido
// e documentado no fórum oficial do Google (generateContent devolve
// 404 pro modelo gemini-2.5-flash mesmo ele aparecendo como disponível
// em ListModels, específico de algumas chaves/projetos). Solução: uma
// lista de modelos, tentados em ordem — se um devolver 404, tenta o
// próximo antes de desistir. Todos gratuitos (plano free), como pedido
// em 16/set/2026.
// Corrigido em 16/set/2026: se GEMINI_MODEL estivesse definido no
// ambiente, a lista de respaldo virava só ESSE modelo — anulando o
// fallback inteiro. Agora, se a env var existir, ela entra PRIMEIRO
// na lista, mas os respaldos continuam disponíveis se ela falhar.
// Atualizado em 17/set/2026: confirmado via log real do Vercel que a
// própria API do Google devolvia "This model models/gemini-2.5-flash
// is no longer available to new users [...] use models/gemini-3.6-flash".
// Não era bug de código — os modelos 2.0/1.5 já foram desligados pelo
// Google, e o 2.5-flash parou de aceitar chaves novas. Lista
// atualizada pros modelos atuais, gratuitos, confirmados em set/2026.

// Mesmo controle de API já usado pra conversão de prova (aba "Controle
// de API" do painel admin) — fonte separada (gabarito_comentado_ia)
// pra dar visibilidade de quanto CADA funcionalidade consome, não só
// o total do Gemini.
const FONTE_NOME = 'gemini';
const FONTE_TIPO_DADO = 'gabarito_comentado_ia';

async function fonteEstaAtiva(): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from('investimento_fontes_captura').select('ativa').eq('nome', FONTE_NOME).eq('tipo_dado', FONTE_TIPO_DADO).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

async function registrarResultado(sucesso: boolean) {
  await supabaseAdmin.rpc('increment_fonte_captura', { p_nome: FONTE_NOME, p_tipo_dado: FONTE_TIPO_DADO, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json({ ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.' }, { status: 500 });
  }
  if (!(await fonteEstaAtiva())) {
    return NextResponse.json({ ok: false, motivo: 'A geração por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { questaoId } = await req.json();
  if (!questaoId) {
    return NextResponse.json({ ok: false, motivo: 'Questão não informada.' }, { status: 400 });
  }

  const { data: questao, error: errQuestao } = await supabaseAdmin.from('estudo_questao').select('*').eq('id', questaoId).maybeSingle();
  if (errQuestao || !questao) {
    return NextResponse.json({ ok: false, motivo: 'Questão não encontrada.' }, { status: 404 });
  }

  const { data: alternativas } = await supabaseAdmin.from('estudo_questao_alternativa').select('letra, texto, correta').eq('questao_id', questaoId).order('letra');

  const { data: vinculos } = await supabaseAdmin.from('estudo_questao_topico').select('topico_id').eq('questao_id', questaoId);
  const topicoIds = (vinculos || []).map((v) => v.topico_id);
  let caminhosTopico: string[] = [];
  if (topicoIds.length > 0) {
    // Busca a árvore completa (sem filtro de cargo, já que só precisamos
    // resolver o caminho dos tópicos específicos vinculados a essa questão).
    const { data: todosItens } = await supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto');
    const porId = new Map((todosItens || []).map((i) => [i.id as string, i]));
    const caminho = (id: string): string => {
      const item = porId.get(id);
      if (!item) return '';
      const pai = item.parent_id ? caminho(item.parent_id as string) : '';
      return pai ? `${pai} > ${item.texto}` : (item.texto as string);
    };
    caminhosTopico = topicoIds.map((id) => caminho(id)).filter(Boolean);
  }

  const alternativaCorreta = (alternativas || []).find((a) => a.correta);

  let prompt = `Você é um professor especialista em concursos públicos brasileiros. Gere um GABARITO COMENTADO didático pra essa questão, seguindo essa estrutura:

1. Explicação clara de por que a alternativa correta está certa.
2. Justificativa rápida de por que cada alternativa errada está errada (uma frase por alternativa).
3. Fundamentação/conceito relacionado (lei, princípio, regra gramatical etc — só se você tiver certeza; se não souber a base legal exata, não invente número de artigo).
4. Um ponto de atenção pra prova (uma "pegadinha" comum sobre esse tema, se houver).

Se a questão ou as alternativas não derem informação suficiente pra ter certeza da resposta, diga isso claramente em vez de inventar.

Enunciado: ${questao.enunciado}
`;

  if (questao.texto_apoio) prompt += `\nTexto de apoio: ${questao.texto_apoio}\n`;

  if (questao.tipo === 'discursiva') {
    prompt += `\nEssa é uma questão DISCURSIVA (sem alternativas). Gere uma resposta-modelo esperada, não um comentário de múltipla escolha.`;
  } else {
    prompt += `\nAlternativas:\n${(alternativas || []).map((a) => `(${a.letra}) ${a.texto}`).join('\n')}\n`;
    prompt += alternativaCorreta ? `\nAlternativa marcada como correta no sistema: ${alternativaCorreta.letra}\n` : `\nNenhuma alternativa está marcada como correta no sistema ainda — identifique qual você acha que é a certa e avise isso no comentário.\n`;
  }

  if (caminhosTopico.length > 0) prompt += `\nTópico(s) do conteúdo programático vinculado(s) a essa questão: ${caminhosTopico.join(' | ')}\n`;

  prompt += `\nDevolva só o texto do comentário, sem repetir o enunciado, sem markdown de título, pronto pra ser lido diretamente pelo aluno.`;


  try {
    {
      const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.gerar-gabarito-comentado', rota: 'gerar-gabarito-comentado', tipoDado: FONTE_TIPO_DADO, parts: [{ text: prompt }] });
      if (!r.ok) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
      }
      const textoGerado = r.texto;

      if (!textoGerado.trim()) {
        await registrarResultado(false);
        return NextResponse.json({ ok: false, motivo: 'A IA não conseguiu gerar um comentário pra essa questão.' }, { status: 502 });
      }

      await registrarResultado(true);
      return NextResponse.json({ ok: true, comentario: textoGerado.trim() });
    }

    // Chegou aqui só se TODOS os modelos da lista devolveram 404.
  } catch (error) {
    console.error('Error chamando a API do Gemini (gabarito comentado):', error);
    await registrarResultado(false);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra conectar com a IA agora. Tenta de novo em instantes.' }, { status: 500 });
  }
}
