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

/** Incorporar uma questão do Acervo Compartilhado — pedido por
 *  o dono em 16/set/2026. Cria uma questão NOVA, avulsa, do usuário
 *  que está incorporando, copiando só o CONTEÚDO (enunciado,
 *  alternativas, gabarito, caminho dos tópicos). A cópia NÃO tem
 *  nenhuma referência de volta pra questão original — sem
 *  fase_id/owner_id/qualquer FK que ligue as duas. Os tópicos são
 *  recriados (ou reaproveitados se já existirem com o mesmo texto) na
 *  própria árvore avulsa do usuário que incorpora, nunca reaproveita
 *  os nós do dono original. */
export async function POST(req: NextRequest) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    return NextResponse.json({ ok: false, motivo: 'Sessão inválida.' }, { status: 401 });
  }

  const { questaoId } = await req.json();
  if (!questaoId) {
    return NextResponse.json({ ok: false, motivo: 'Questão não informada.' }, { status: 400 });
  }

  const { data: original, error: errOriginal } = await supabaseAdmin.from('estudo_questao').select('*').eq('id', questaoId).eq('compartilhada', true).maybeSingle();
  if (errOriginal || !original) {
    return NextResponse.json({ ok: false, motivo: 'Questão não encontrada no acervo compartilhado.' }, { status: 404 });
  }

  const { data: alternativasOriginais } = await supabaseAdmin.from('estudo_questao_alternativa').select('letra, texto, correta').eq('questao_id', questaoId).order('letra');

  const { data: vinculosOriginais } = await supabaseAdmin.from('estudo_questao_topico').select('topico_id').eq('questao_id', questaoId);
  const topicoIdsOriginais = (vinculosOriginais || []).map((v) => v.topico_id);
  let caminhosTopico: string[] = [];
  if (topicoIdsOriginais.length > 0) {
    const { data: todosItens } = await supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto');
    const porId = new Map((todosItens || []).map((i) => [i.id as string, i]));
    const partesDoCaminho = (id: string): string[] => {
      const item = porId.get(id);
      if (!item) return [];
      const pai = item.parent_id ? partesDoCaminho(item.parent_id as string) : [];
      return [...pai, item.texto as string];
    };
    caminhosTopico = topicoIdsOriginais.map((id) => partesDoCaminho(id).join(' > ')).filter(Boolean);
  }

  // BUG_RLS_RETURNING (corrigido 25/set/2026): id gerado aqui, insert sem .select().
  const novaQuestao = { id: crypto.randomUUID() };
  const { error: errNova } = await supabaseAdmin
    .from('estudo_questao')
    .insert([
      {
        id: novaQuestao.id,
        owner_id: userId,
        fase_id: null,
        tipo: original.tipo,
        texto_apoio: original.texto_apoio,
        enunciado: original.enunciado,
        gabarito_comentado: original.gabarito_comentado,
        situacao: 'vigente',
        ativo: true,
        compartilhada: false,
        // Pedido em 17/set/2026: rastro MÍNIMO da origem —
        // só o id da questão original, sem nenhum outro dado pessoal
        // ou de desempenho. Usado exclusivamente pra rotear reportes
        // de erro de volta pra quem compartilhou, quando essa cópia
        // apresentar um problema (o próprio dono original nunca vê
        // esse rastro diretamente, só o backend usa isso).
        origem_questao_id: questaoId,
      },
    ]);

  if (errNova) {
    console.error('Error criando cópia da questão incorporada:', errNova);
    return NextResponse.json({ ok: false, motivo: 'Não deu pra incorporar agora. Tenta de novo em instantes.' }, { status: 500 });
  }

  if (alternativasOriginais && alternativasOriginais.length > 0) {
    await supabaseAdmin.from('estudo_questao_alternativa').insert(alternativasOriginais.map((a) => ({ questao_id: novaQuestao.id, letra: a.letra, texto: a.texto, correta: a.correta })));
  }

  if (caminhosTopico.length > 0) {
    const { data: meusItensAvulsos } = await supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto').eq('owner_id', userId).is('cargo_id', null);
    const itensExistentes: { id: string; parent_id: string | null; texto: string }[] = meusItensAvulsos || [];

    for (const caminho of caminhosTopico) {
      const partes = caminho.split(' > ').map((p) => p.trim());
      let parentId: string | null = null;
      let topicoFinalId: string | null = null;
      for (const parte of partes) {
        const existente = itensExistentes.find((i) => i.parent_id === parentId && i.texto.trim().toLowerCase() === parte.toLowerCase());
        if (existente) {
          parentId = existente.id;
          topicoFinalId = existente.id;
        } else {
          const criado: { id: string; parent_id: string | null; texto: string } = { id: crypto.randomUUID(), parent_id: parentId, texto: parte };
          const { error: errTopico } = await supabaseAdmin.from('estudo_conteudo_programatico').insert([{ id: criado.id, owner_id: userId, cargo_id: null, parent_id: parentId, texto: parte }]);
          if (errTopico) break;
          itensExistentes.push({ id: criado.id, parent_id: criado.parent_id, texto: criado.texto });
          parentId = criado.id;
          topicoFinalId = criado.id;
        }
      }
      if (topicoFinalId) {
        await supabaseAdmin.from('estudo_questao_topico').insert([{ questao_id: novaQuestao.id, topico_id: topicoFinalId }]);
      }
    }
  }

  return NextResponse.json({ ok: true, questaoId: novaQuestao.id });
}
