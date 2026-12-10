import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini, fonteIAAtiva, registrarResultadoIA, parseJsonIA } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva, regrasParaPrompt, MODALIDADE_LABEL } from '@/lib/estudo/contextoDiscursiva';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.itens-e-cota';
const TIPO_DADO = 'sugestao_tema_discursiva_ia';
export const maxDuration = 60;

type TemaIA = { titulo: string; area?: string; contexto?: string; enunciado?: string; margem_seguranca?: boolean };

/** Gerar Temas/Questões da Discursiva por IA — criado em 22/set/2026
 *  (Grupo A) e ampliado em 24/set/2026:
 *  - Aceita `itemId`: numa prova com vários itens (ex.: 2 questões + 1
 *    peça/redação), gera propostas SÓ para aquele item, usando as
 *    disciplinas, a modalidade e as regras dele. Redação gera tema +
 *    proposta; questão/caso/peça gera o enunciado completo (situação e
 *    quesitos) no estilo da banca.
 *  - Usa a busca Google para ligar o tema a fatos reais; se a cota da
 *    busca acabar, segue sem ela (e avisa), em vez de falhar.
 *  - Nunca inventa notícia nem URL: fontes vêm só do grounding real. */
export async function POST(req: NextRequest) {
  if (!(await fonteIAAtiva(supabaseAdmin, TIPO_DADO))) {
    return NextResponse.json({ ok: false, motivo: 'A sugestão de temas por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }

  const { faseId, itemId } = await req.json();
  if (!faseId) return NextResponse.json({ ok: false, motivo: 'Fase não informada.' }, { status: 400 });

  const { data: fase } = await supabaseAdmin.from('estudo_fase').select('cargo_id').eq('id', faseId).maybeSingle();
  if (!fase) return NextResponse.json({ ok: false, motivo: 'Fase não encontrada.' }, { status: 404 });

  const { data: cronograma } = await supabaseAdmin.from('estudo_fase_cronograma_temas').select('*').eq('fase_id', faseId).maybeSingle();
  const quantidade = cronograma?.quantidade_por_semana ?? 3;
  const margemSegurancaAtiva = cronograma?.margem_seguranca_ativa ?? true;
  const indicacaoManual: string | null = cronograma?.indicacao_manual_tema || null;

  const regras = await carregarRegrasDiscursiva(supabaseAdmin, faseId, itemId || null);
  if (itemId && !regras.item) return NextResponse.json({ ok: false, motivo: 'Item da prova não encontrado.' }, { status: 404 });
  const modalidade = regras.efetiva?.modalidade || 'redacao';
  const ehRedacao = modalidade === 'redacao';

  const { data: itensConteudo } = await supabaseAdmin.from('estudo_conteudo_programatico').select('id, parent_id, texto').eq('cargo_id', fase.cargo_id);
  const materias = (itensConteudo || []).filter((i) => !i.parent_id).map((m) => m.texto);
  const disciplinasItem = regras.item?.disciplinas || [];

  let queryExistentes = supabaseAdmin.from('estudo_fase_tema').select('titulo').eq('fase_id', faseId);
  if (itemId) queryExistentes = queryExistentes.eq('item_id', itemId);
  const { data: temasExistentes } = await queryExistentes;
  const titulosExistentes = (temasExistentes || []).map((t) => t.titulo);

  let prompt = `Você é um professor especialista em provas discursivas de concursos públicos brasileiros${regras.banca ? `, que conhece o estilo da banca ${regras.banca}` : ''}.\n\n`;
  prompt += regrasParaPrompt(regras);

  if (ehRedacao) {
    if (regras.temasEdital.length > 0) prompt += `\nO EDITAL LISTA estes eixos para a redação (base principal da busca): ${regras.temasEdital.join(', ')}\n`;
    else if (materias.length > 0) prompt += `\nO edital não lista eixos separados — use o conteúdo programático como referência: ${materias.join(', ')}\n`;
  } else {
    const base = disciplinasItem.length > 0 ? disciplinasItem : materias;
    if (base.length > 0) prompt += `\nDisciplinas/assuntos que este item cobra: ${base.join(', ')}\n`;
  }
  if (indicacaoManual) prompt += `Indicação adicional de foco dada pelo aluno: ${indicacaoManual}\n`;
  if (titulosExistentes.length > 0) prompt += `\nJá sugeridos antes (NÃO repita): ${titulosExistentes.join(' | ')}\n`;

  if (ehRedacao) {
    prompt += `\nUse a busca do Google para encontrar notícias e discussões REAIS e ATUAIS ligadas a esses eixos. Sugira exatamente ${quantidade} tema(s) prováveis de redação, cada um ligado a um fato real encontrado. Para cada tema, escreva também uma PROPOSTA no formato de prova ("enunciado"): o comando da redação e 1 ou 2 textos de apoio curtos ESCRITOS POR VOCÊ resumindo os fatos (nunca copie trechos de reportagens).`;
  } else {
    prompt += `\nCrie exatamente ${quantidade} proposta(s) de ${MODALIDADE_LABEL[modalidade].toLowerCase()} no estilo da banca, sobre os assuntos acima. Para cada uma, o "enunciado" deve trazer a situação-problema (quando couber) e os quesitos numerados, exatamente como apareceria na prova. Use a busca do Google para ancorar em legislação e jurisprudência atuais e em casos reais recentes quando fizer sentido.`;
  }
  if (margemSegurancaAtiva) prompt += ` Além dessas, sugira até 2 EXTRAS de "margem de segurança" — assuntos emergindo com força nas notícias recentes.`;
  prompt += `\n\nResponda SOMENTE em JSON válido, sem markdown, nesse formato exato:\n`;
  prompt += `{"temas": [{"titulo": "título curto", "area": "eixo ou disciplina", "contexto": "1-2 frases ligando a proposta a um fato, lei ou decisão real", "enunciado": "proposta completa como na prova", "margem_seguranca": false}]}`;

  const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.gerar-temas-discursiva', rota: 'gerar-temas-discursiva', tipoDado: TIPO_DADO, parts: [{ text: prompt }], comBusca: true, permitirSemBusca: true });
  if (!r.ok) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
  }

  const parsed = parseJsonIA<{ temas?: TemaIA[] }>(r.texto);
  if (!parsed?.temas || parsed.temas.length === 0) {
    console.error('Resposta inesperada da IA (temas discursiva):', r.texto.slice(0, 500));
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
  }

  const geradoEm = new Date().toISOString();
  // BUG_RLS_RETURNING: ids gerados aqui, insert sem .select().
  const novosTemas = parsed.temas.filter((t) => t.titulo).map((t, i) => ({
    id: crypto.randomUUID(),
    fase_id: faseId,
    item_id: itemId || null,
    titulo: t.titulo,
    area: t.area || null,
    observacao: t.contexto || null,
    enunciado: t.enunciado || null,
    origem: 'ia' as const,
    aceito: false,
    margem_seguranca: !!t.margem_seguranca,
    contexto_ia: t.contexto || null,
    fontes_ia: r.grounding.length > 0 ? r.grounding : null,
    gerado_em: geradoEm,
    ordem: 1000 + i,
  }));

  const { error: errInsert } = await supabaseAdmin.from('estudo_fase_tema').insert(novosTemas);
  if (errInsert) {
    console.error('Erro salvando temas gerados pela IA:', errInsert);
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'A IA gerou os temas, mas não deu pra salvar agora.' }, { status: 500 });
  }

  await supabaseAdmin.from('estudo_fase_cronograma_temas').upsert([{ fase_id: faseId, ultima_geracao_em: geradoEm }], { onConflict: 'fase_id' });
  await registrarResultadoIA(supabaseAdmin, TIPO_DADO, true);
  return NextResponse.json({
    ok: true,
    versao: VERSAO,
    temas: novosTemas,
    aviso: r.semBusca ? 'A cota da busca Google acabou por hoje, então estas propostas foram geradas sem consultar notícias atuais.' : null,
  });
}
