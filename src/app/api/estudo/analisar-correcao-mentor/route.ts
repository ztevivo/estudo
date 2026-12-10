import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chamarGemini, fonteIAAtiva, registrarResultadoIA, parseJsonIA, type ParteGemini } from '@/lib/ia/gemini';
import { carregarRegrasDiscursiva, regrasParaPrompt, calcularResultado } from '@/lib/estudo/contextoDiscursiva';
import type { CorrecaoIA } from '@/types/estudo';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const VERSAO = '2026-09-24.mentor-comparacao';
const TIPO_DADO = 'analise_correcao_mentor_ia';
export const maxDuration = 60;

/** Correção Nível 2 — IA confere o mentor. Refeita em 24/set/2026 para
 *  o fluxo que o dono descreveu:
 *  1) o aluno envia a redação; 2) a IA corrige SEM ver o mentor (Nível
 *  1, obrigatório antes desta etapa, para a comparação ser honesta);
 *  3) o aluno envia a correção do mentor (arquivo, observações e nota);
 *  4) aqui a IA: (a) compara critério a critério a correção dela com a
 *  do mentor; (b) RECORRIGE a redação considerando o que o mentor
 *  apontou — a nota reavaliada é calculada no servidor, com as regras
 *  do edital; (c) diz se a orientação do mentor está alinhada ao edital
 *  e à banca, listando o que ele acertou e o que é questionável. */
export async function POST(req: NextRequest) {
  if (!(await fonteIAAtiva(supabaseAdmin, TIPO_DADO))) {
    return NextResponse.json({ ok: false, motivo: 'A análise por IA está temporariamente desligada no painel admin (Controle de API).' }, { status: 503 });
  }
  const { correcaoMentorId } = await req.json();
  if (!correcaoMentorId) return NextResponse.json({ ok: false, motivo: 'Correção do mentor não informada.' }, { status: 400 });

  const { data: mentor } = await supabaseAdmin.from('estudo_pratica_correcao_mentor').select('*').eq('id', correcaoMentorId).maybeSingle();
  if (!mentor) return NextResponse.json({ ok: false, motivo: 'Correção do mentor não encontrada.' }, { status: 404 });
  const { data: pratica } = await supabaseAdmin.from('estudo_fase_tema_pratica').select('*, estudo_fase_tema(titulo, fase_id, item_id, enunciado, espelho_texto)').eq('id', mentor.pratica_id).maybeSingle();
  if (!pratica?.texto_redacao) return NextResponse.json({ ok: false, motivo: 'A prática não tem o texto da redação — envie o texto ou a foto da folha primeiro.' }, { status: 400 });

  const { data: nivel1 } = await supabaseAdmin.from('estudo_pratica_correcao_ia').select('*').eq('pratica_id', pratica.id).order('gerado_em', { ascending: false }).limit(1).maybeSingle();
  if (!nivel1) return NextResponse.json({ ok: false, motivo: 'Primeiro peça a correção da IA sem o mentor (etapa 2). Assim a comparação é justa.' }, { status: 400 });
  const ia = nivel1 as CorrecaoIA;

  const faseId: string | null = pratica.estudo_fase_tema?.fase_id || null;
  const regras = faseId ? await carregarRegrasDiscursiva(supabaseAdmin, faseId, pratica.estudo_fase_tema?.item_id || null) : null;

  // Anexo do mentor (imagem/PDF)
  let anexo: { mime: string; data: string } | null = null;
  if (mentor.anexo_url) {
    try {
      const r = await fetch(mentor.anexo_url);
      if (r.ok) anexo = { mime: r.headers.get('content-type') || (mentor.anexo_url.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'), data: Buffer.from(await r.arrayBuffer()).toString('base64') };
    } catch (err) {
      console.error('Erro baixando anexo do mentor:', err);
    }
  }

  let prompt = `Você é um corretor experiente de provas discursivas de concursos públicos${regras?.banca ? `, que conhece o padrão da banca ${regras.banca}` : ''}. Um aluno recebeu DUAS correções da mesma redação: uma sua (feita antes, sem ver o mentor) e uma do mentor humano dele. Sua tarefa é comparar as duas com honestidade, recorrigir a redação considerando o que o mentor apontou e dizer se a orientação do mentor está correta segundo o edital.\n\n`;
  if (regras) prompt += regrasParaPrompt(regras) + '\n';
  prompt += `PROPOSTA: ${pratica.estudo_fase_tema?.titulo || 'não informada'}\n`;
  if (pratica.estudo_fase_tema?.enunciado) prompt += `Enunciado:\n"""\n${pratica.estudo_fase_tema.enunciado}\n"""\n`;
  if (pratica.estudo_fase_tema?.espelho_texto) prompt += `Espelho real da banca:\n"""\n${pratica.estudo_fase_tema.espelho_texto}\n"""\n`;
  prompt += `\nREDAÇÃO DO ALUNO:\n"""\n${pratica.texto_redacao}\n"""\n`;
  prompt += `\nSUA CORREÇÃO ANTERIOR (sem o mentor):\n`;
  if (ia.nota_estimada != null) prompt += `- Nota: ${ia.nota_estimada}${ia.nota_maxima ? `/${ia.nota_maxima}` : ''}\n`;
  for (const c of ia.notas_criterios || []) prompt += `- ${c.criterio}: ${c.percentual}% — ${c.comentario}\n`;
  if (ia.opiniao_geral) prompt += `- Opinião geral: ${ia.opiniao_geral}\n`;
  if (ia.erros_identificados?.length) prompt += `- Erros apontados: ${ia.erros_identificados.slice(0, 15).map((e: any) => `"${e.trecho}" (${e.tipo})`).join('; ')}\n`;
  prompt += `\nCORREÇÃO DO MENTOR (${mentor.tipo_orientacao || 'orientação'}):\n`;
  if (mentor.nota_mentor != null) prompt += `- Nota dada pelo mentor: ${mentor.nota_mentor}\n`;
  if (mentor.observacoes_mentor) prompt += `- O que o aluno anotou das orientações: ${mentor.observacoes_mentor}\n`;
  if (anexo) prompt += `- A correção escrita do mentor está no anexo (imagem ou PDF). Leia com atenção, inclusive marcações no texto.\n`;
  prompt += `\nResponda SOMENTE em JSON válido, sem markdown:\n`;
  prompt += `{"comparacao_criterios": [{"criterio": "nome do critério", "ia": "o que você tinha avaliado", "mentor": "o que o mentor avaliou", "comentario": "quem está mais próximo do edital e por quê"}], `;
  prompt += `"criterios_revisados": [{"criterio": "nome exato do critério", "percentual": 0, "comentario": "sua avaliação revisada, considerando o que o mentor apontou e você concorda"}], `;
  prompt += `"alinhamento": "alinhado|parcial|divergente", "avaliacao_mentor": "a orientação do mentor está correta segundo o edital e a banca? explique", "orientacoes_certas": ["o que o mentor orientou bem"], "orientacoes_questionaveis": ["o que o mentor orientou de forma questionável ou contrária ao edital, com justificativa"], `;
  prompt += `"concordancias": ["pontos em que você concorda com o mentor"], "discordancias": ["pontos em que discorda, com justificativa"], "pontos_adicionais": "algo que nenhum dos dois apontou", "opiniao_geral": "resumo para o aluno: o que fazer na próxima redação"}\n`;
  prompt += `Regras: em "criterios_revisados", avalie TODOS os critérios, com o nome exatamente como nas regras; mude sua avaliação só onde o mentor apontou algo que você reconhece como correto — não aceite correção do mentor que contrarie o edital. Não calcule a nota final (o sistema calcula). Não invente o que o mentor escreveu: se não houver anexo nem observações sobre um critério, diga "o mentor não comentou".`;

  const parts: ParteGemini[] = [{ text: prompt }];
  if (anexo) parts.push({ inline_data: { mime_type: anexo.mime, data: anexo.data } });
  const r = await chamarGemini({ admin: supabaseAdmin, funcao: 'estudo.analisar-correcao-mentor', rota: 'analisar-correcao-mentor', tipoDado: TIPO_DADO, parts, json: true });
  if (!r.ok) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: r.motivo }, { status: 502 });
  }
  const p = parseJsonIA<{
    comparacao_criterios?: { criterio: string; ia: string; mentor: string; comentario: string }[];
    criterios_revisados?: { criterio?: string; percentual?: number; comentario?: string }[];
    alinhamento?: string; avaliacao_mentor?: string; orientacoes_certas?: string[]; orientacoes_questionaveis?: string[];
    concordancias?: string[]; discordancias?: string[]; pontos_adicionais?: string; opiniao_geral?: string;
  }>(r.texto);
  if (!p) {
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'A IA respondeu num formato inesperado. Tenta de novo.' }, { status: 502 });
  }

  // Nota reavaliada: mesma conta do Nível 1, com os critérios revisados.
  let notaReavaliada: number | null = null;
  let calculo: string | null = null;
  if (regras?.config && (p.criterios_revisados || []).length > 0) {
    const zeradoresAntes = (ia.zeradores_detectados || []).map((z) => ({ descricao: z.descricao, detectado: true, justificativa: z.justificativa }));
    const res = calcularResultado(regras, p.criterios_revisados || [], zeradoresAntes, ia.numero_erros_linguisticos ?? null, pratica.linhas_folha, false);
    notaReavaliada = res.notaEstimada;
    calculo = res.calculo;
  }

  const agora = new Date().toISOString();
  const analise = {
    id: crypto.randomUUID(),
    correcao_mentor_id: mentor.id,
    correcao_ia_id: ia.id,
    concordancias: p.concordancias || [],
    discordancias: p.discordancias || [],
    pontos_adicionais: p.pontos_adicionais || null,
    opiniao_geral: p.opiniao_geral || null,
    alinhamento: ['alinhado', 'parcial', 'divergente'].includes(String(p.alinhamento)) ? p.alinhamento : null,
    avaliacao_mentor: p.avaliacao_mentor || null,
    orientacoes_certas: p.orientacoes_certas || [],
    orientacoes_questionaveis: p.orientacoes_questionaveis || [],
    comparacao_criterios: p.comparacao_criterios || [],
    nota_ia_original: ia.nota_estimada ?? null,
    nota_mentor: mentor.nota_mentor ?? null,
    nota_reavaliada: notaReavaliada,
    nota_maxima: ia.nota_maxima ?? regras?.efetiva?.nota_maxima ?? null,
    calculo_reavaliado: calculo,
    gerado_em: agora,
    created_at: agora,
  };
  // BUG_RLS_RETURNING: id gerado aqui, insert sem .select().
  const { error } = await supabaseAdmin.from('estudo_pratica_correcao_mentor_analise_ia').insert([analise]);
  if (error) {
    console.error('Erro salvando comparação IA x mentor:', error);
    await registrarResultadoIA(supabaseAdmin, TIPO_DADO, false);
    return NextResponse.json({ ok: false, motivo: 'A IA analisou, mas não deu pra salvar agora.' }, { status: 500 });
  }
  await registrarResultadoIA(supabaseAdmin, TIPO_DADO, true);
  return NextResponse.json({ ok: true, versao: VERSAO, analise });
}
