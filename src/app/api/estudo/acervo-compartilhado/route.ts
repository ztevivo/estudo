import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function getUserIdFromRequest(req: NextRequest): Promise<string | null> {
  const auth = req.headers.get('authorization');
  const token = auth?.replace('Bearer ', '');
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

/** Acervo Compartilhado — pedido em 16/set/2026: lista
 *  questões marcadas como compartilhadas por OUTROS usuários, com só
 *  o CONTEÚDO (enunciado, alternativas, gabarito, caminho do tópico
 *  como texto simples). Nunca inclui owner_id, histórico de
 *  desempenho, anotações ou qualquer métrica — essas ficam em outras
 *  tabelas, sempre isoladas por owner_id via RLS, e essa rota nem
 *  consulta elas. Usa service role só pra resolver o NOME dos tópicos
 *  do dono original (informação de conteúdo, não pessoal) — sem isso,
 *  o RLS de estudo_conteudo_programatico bloquearia até o nome do
 *  assunto pra quem não é o dono. */
export async function GET(req: NextRequest) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ ok: false, motivo: 'Sessão inválida.' }, { status: 401 });
  }

  const { data: publicas, error } = await supabaseAdmin
    .from('estudo_questao')
    .select('id, tipo, texto_apoio, enunciado, gabarito_comentado, numero_sequencial, created_at')
    .eq('compartilhada', true)
    .neq('owner_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error buscando acervo compartilhado (públicas):', error);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra carregar o acervo agora.' }, { status: 500 });
  }

  // Questões compartilhadas DIRETAMENTE comigo (por e-mail) — pedido
  // em 16/set/2026, separado do compartilhamento público.
  const { data: direcionadas } = await supabaseAdmin.from('estudo_questao_compartilhamento_direcionado').select('questao_id').eq('destinatario_id', userId);
  const idsDirecionados = (direcionadas || []).map((d) => d.questao_id);
  let questoesDirecionadas: typeof publicas = [];
  if (idsDirecionados.length > 0) {
    const { data } = await supabaseAdmin.from('estudo_questao').select('id, tipo, texto_apoio, enunciado, gabarito_comentado, numero_sequencial, created_at').in('id', idsDirecionados);
    questoesDirecionadas = data || [];
  }

  const idsJaIncluidos = new Set((publicas || []).map((q) => q.id));
  const questoes = [...(publicas || []), ...questoesDirecionadas.filter((q) => !idsJaIncluidos.has(q.id))];

  if (!questoes) {
    console.error('Error buscando acervo compartilhado:', error);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra carregar o acervo agora.' }, { status: 500 });
  }
  if (questoes.length === 0) {
    return NextResponse.json({ ok: true, questoes: [] });
  }

  const questaoIds = questoes.map((q) => q.id);
  const { data: alternativas } = await supabaseAdmin.from('estudo_questao_alternativa').select('questao_id, letra, texto, correta').in('questao_id', questaoIds).order('letra');
  const altsPorQuestao = new Map<string, { letra: string; texto: string; correta: boolean }[]>();
  (alternativas || []).forEach((a) => {
    if (!altsPorQuestao.has(a.questao_id)) altsPorQuestao.set(a.questao_id, []);
    altsPorQuestao.get(a.questao_id)!.push({ letra: a.letra, texto: a.texto, correta: a.correta });
  });

  const { data: vinculos } = await supabaseAdmin.from('estudo_questao_topico').select('questao_id, topico_id').in('questao_id', questaoIds);
  const topicoIdsUnicos = Array.from(new Set((vinculos || []).map((v) => v.topico_id)));
  let caminhoPorTopico = new Map<string, string>();
  if (topicoIdsUnicos.length > 0) {
    const { data: todosItens } = await supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto');
    const porId = new Map((todosItens || []).map((i) => [i.id as string, i]));
    const caminho = (id: string): string => {
      const item = porId.get(id);
      if (!item) return '';
      const pai = item.parent_id ? caminho(item.parent_id as string) : '';
      return pai ? `${pai} > ${item.texto}` : (item.texto as string);
    };
    topicoIdsUnicos.forEach((id) => caminhoPorTopico.set(id, caminho(id)));
  }
  const caminhosPorQuestao = new Map<string, string[]>();
  (vinculos || []).forEach((v) => {
    if (!caminhosPorQuestao.has(v.questao_id)) caminhosPorQuestao.set(v.questao_id, []);
    const caminho = caminhoPorTopico.get(v.topico_id);
    if (caminho) caminhosPorQuestao.get(v.questao_id)!.push(caminho);
  });

  const resultado = questoes.map((q) => ({
    id: q.id,
    tipo: q.tipo,
    textoApoio: q.texto_apoio,
    enunciado: q.enunciado,
    gabaritoComentado: q.gabarito_comentado,
    numeroSequencial: q.numero_sequencial,
    alternativas: altsPorQuestao.get(q.id) || [],
    topicos: caminhosPorQuestao.get(q.id) || [],
  }));

  return NextResponse.json({ ok: true, questoes: resultado });
}
