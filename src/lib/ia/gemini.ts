import type { SupabaseClient } from '@supabase/supabase-js';

/** Chamada única ao Gemini — criada em 24/set/2026 depois do erro
 *  "cota gratuita atingida" que apareceu ao gerar temas sem ter
 *  usado quase nada.
 *
 *  Causas encontradas no código antigo (cada rota tinha o próprio laço):
 *  1. No primeiro 429, a rota DESISTIA — nunca tentava o próximo modelo,
 *     embora a cota gratuita do Gemini seja POR MODELO (outro modelo
 *     quase sempre ainda tem cota).
 *  2. A sugestão de temas usa a Busca Google (grounding), que tem uma
 *     cota própria e bem menor que a do modelo. Estourando só a da
 *     busca, a rota falhava inteira em vez de seguir sem busca.
 *  3. A mensagem de erro não dizia QUAL limite estourou (por minuto,
 *     por dia, da busca), e as rotas novas nem apareciam no Controle
 *     de API — não dava pra saber se o limite tinha mesmo acabado.
 *
 *  Agora: tenta cada modelo; em 429/5xx/404 passa pro próximo; se todos
 *  falharem com a busca ligada e a rota permitir, repete sem a busca;
 *  cada tentativa fica registrada em ia_chamadas_log com o
 *  motivo exato devolvido pelo Google. */

export const MODELOS_GEMINI = Array.from(new Set([process.env.GEMINI_MODEL, 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'].filter((m): m is string => !!m)));

/** Modelos para chamadas COM busca Google (revisto em 17/out/2026).
 *  Os 2.5 Flash/Flash-Lite (busca grátis) foram testados e o Google responde 404 "no longer available to
 *  new users". Nos modelos atuais a busca Google só existe com faturamento ativo na chave (5 mil
 *  buscas/mês grátis no plano pago); sem isso, todo pedido com busca volta 429 sem cota identificada.
 *  GEMINI_MODEL_BUSCA permite fixar outro modelo sem mexer no código. */
export const MODELOS_GEMINI_BUSCA = Array.from(new Set([process.env.GEMINI_MODEL_BUSCA, ...MODELOS_GEMINI].filter((m): m is string => !!m)));

export type ParteGemini = { text: string } | { inline_data: { mime_type: string; data: string } };

export type ResultadoGemini =
  | { ok: true; texto: string; modelo: string; semBusca: boolean; grounding: { titulo: string; url: string }[] }
  | { ok: false; motivo: string; status: number };

type OpcoesGemini = {
  admin: SupabaseClient;
  /** Chave da função no catálogo ia_funcoes (ex.: 'estudo.corrigir-redacao-ia').
   *  Regra do sistema (01/out/2026): toda chamada de IA aparece no Admin
   *  separada por módulo e função — nunca só "gemini". */
  funcao: string;
  /** Usuário (e empresa, quando houver) que disparou a chamada, quando houver. */
  userId?: string | null;
  empresaId?: string | null;
  rota: string;
  tipoDado: string;
  parts: ParteGemini[];
  comBusca?: boolean;
  /** Se a busca Google estourar a cota, tenta de novo sem ela. */
  permitirSemBusca?: boolean;
  /** Pede resposta em JSON puro (quando não usa busca). */
  json?: boolean;
};

type Cota = { quotaId: string | null; retrySegundos: number | null };

function lerCota(corpo: string): Cota {
  try {
    const erro = JSON.parse(corpo)?.error;
    const detalhes: any[] = erro?.details || [];
    const falha = detalhes.find((d) => String(d['@type'] || '').includes('QuotaFailure'));
    const retry = detalhes.find((d) => String(d['@type'] || '').includes('RetryInfo'));
    const quotaId: string | null = falha?.violations?.[0]?.quotaId || falha?.violations?.[0]?.quotaMetric || null;
    const retrySegundos = retry?.retryDelay ? parseInt(String(retry.retryDelay).replace(/[^0-9]/g, ''), 10) || null : null;
    return { quotaId, retrySegundos };
  } catch {
    return { quotaId: null, retrySegundos: null };
  }
}

function explicarCota(cota: Cota, comBusca: boolean): string {
  const id = (cota.quotaId || '').toLowerCase();
  if (id.includes('search') || id.includes('grounding')) return 'O limite diário da busca Google da IA foi atingido. A IA ainda funciona sem a busca; a busca volta amanhã.';
  if (id.includes('perminute')) return `Muitos pedidos à IA em pouco tempo (limite por minuto). Espere ${cota.retrySegundos ? `uns ${cota.retrySegundos} segundos` : 'um minuto'} e tente de novo.`;
  if (id.includes('perday')) return 'O limite diário gratuito da IA acabou em todos os modelos disponíveis. Ele renova à meia-noite do horário do Pacífico (4h ou 5h da manhã em Brasília).';
  // 429 com busca e sem nenhuma cota identificada = a busca Google não está no plano desta chave
  // (no plano gratuito dos modelos Gemini 3 ela não existe — limite zero, não "esgotado").
  if (comBusca && !cota.quotaId) return 'A busca Google da IA não está liberada na chave do Gemini: nos modelos atuais ela exige o faturamento ativo no Google AI Studio (5 mil buscas grátis por mês no plano pago). As funções de IA sem busca continuam funcionando.';
  return `A IA recusou por limite de uso${comBusca ? ' (com busca Google)' : ''}. Tente de novo em alguns minutos — o motivo exato ficou registrado no log.`;
}

async function registrar(admin: SupabaseClient, dados: { rota: string; tipo_dado: string; modelo: string; status: number; com_busca: boolean; quota_id: string | null; retry_segundos: number | null; mensagem: string | null }, extra: { funcao: string; userId?: string | null; empresaId?: string | null; duracaoMs: number }) {
  const id = crypto.randomUUID();
  const modulo = extra.funcao.split('.')[0] || 'desconhecido';
  try {
    // Log global por módulo/função (painel "IA por função" do Admin).
    await admin.from('ia_chamadas_log').insert([{
      id,
      funcao_chave: extra.funcao,
      modulo,
      provedor: 'gemini',
      modelo: dados.modelo,
      status: dados.status,
      sucesso: dados.status === 200,
      com_busca: dados.com_busca,
      quota_id: dados.quota_id,
      retry_segundos: dados.retry_segundos,
      mensagem: dados.mensagem,
      duracao_ms: extra.duracaoMs,
      user_id: extra.userId ?? null,
      empresa_id: extra.empresaId ?? null,
    }]);
  } catch (err) {
    console.error('Não deu pra registrar a chamada de IA no log global:', err);
  }
}

/** Função desligada no Admin (catálogo ia_funcoes)? Sem cadastro = liberada. */
export async function funcaoIAAtiva(admin: SupabaseClient, funcao: string): Promise<boolean> {
  const { data, error } = await admin.from('ia_funcoes').select('ativa').eq('chave', funcao).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

export async function fonteIAAtiva(admin: SupabaseClient, tipoDado: string): Promise<boolean> {
  const { data, error } = await admin.from('investimento_fontes_captura').select('ativa').eq('nome', 'gemini').eq('tipo_dado', tipoDado).maybeSingle();
  if (error || !data) return true;
  return data.ativa;
}

export async function registrarResultadoIA(admin: SupabaseClient, tipoDado: string, sucesso: boolean) {
  await admin.rpc('increment_fonte_captura', { p_nome: 'gemini', p_tipo_dado: tipoDado, p_campo: sucesso ? 'sucessos_hoje' : 'erros_hoje' });
}

async function tentar(op: OpcoesGemini, comBusca: boolean): Promise<ResultadoGemini & { ultimaCota?: Cota; houve429?: boolean }> {
  let ultimoStatus = 0;
  let ultimaCota: Cota = { quotaId: null, retrySegundos: null };
  let houve429 = false;

  const extra = (inicio: number) => ({ funcao: op.funcao, userId: op.userId, empresaId: op.empresaId, duracaoMs: Date.now() - inicio });
  for (const modelo of comBusca ? MODELOS_GEMINI_BUSCA : MODELOS_GEMINI) {
    const inicio = Date.now();
    let resp: Response;
    try {
      resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: op.parts }],
          ...(comBusca ? { tools: [{ google_search: {} }] } : {}),
          ...(op.json && !comBusca ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
        }),
      });
    } catch (err) {
      await registrar(op.admin, { rota: op.rota, tipo_dado: op.tipoDado, modelo, status: 0, com_busca: comBusca, quota_id: null, retry_segundos: null, mensagem: String(err).slice(0, 500) }, extra(inicio));
      ultimoStatus = 0;
      continue;
    }

    if (!resp.ok) {
      const corpo = await resp.text();
      const cota = resp.status === 429 ? lerCota(corpo) : { quotaId: null, retrySegundos: null };
      if (resp.status === 429) { houve429 = true; ultimaCota = cota; }
      ultimoStatus = resp.status;
      console.error(`Gemini ${op.rota} (${modelo}${comBusca ? ', com busca' : ''}):`, resp.status, corpo.slice(0, 500));
      await registrar(op.admin, { rota: op.rota, tipo_dado: op.tipoDado, modelo, status: resp.status, com_busca: comBusca, quota_id: cota.quotaId, retry_segundos: cota.retrySegundos, mensagem: corpo.slice(0, 3000) }, extra(inicio));
      // 429 = cota daquele modelo; 404 = modelo indisponível; 5xx = instável.
      // Em todos os casos, o próximo modelo pode responder.
      if (resp.status === 429 || resp.status === 404 || resp.status >= 500) continue;
      return { ok: false, motivo: `A IA não respondeu corretamente (código ${resp.status}).`, status: resp.status };
    }

    const data = await resp.json();
    const texto: string = (data?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('');
    const chunks: any[] = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    await registrar(op.admin, { rota: op.rota, tipo_dado: op.tipoDado, modelo, status: 200, com_busca: comBusca, quota_id: null, retry_segundos: null, mensagem: null }, extra(inicio));
    if (!texto) {
      ultimoStatus = 200;
      continue;
    }
    return {
      ok: true,
      texto,
      modelo,
      semBusca: !comBusca,
      grounding: chunks.map((c) => ({ titulo: c?.web?.title || c?.web?.uri || 'Fonte', url: c?.web?.uri || '' })).filter((f) => f.url),
    };
  }

  if (houve429) return { ok: false, motivo: explicarCota(ultimaCota, comBusca), status: 429, ultimaCota, houve429 };
  if (ultimoStatus === 200) return { ok: false, motivo: 'A IA respondeu vazio. Tenta de novo.', status: 502 };
  return { ok: false, motivo: 'Nenhum dos modelos de IA respondeu agora. Tenta de novo em alguns minutos.', status: ultimoStatus || 502 };
}

export async function chamarGemini(op: OpcoesGemini): Promise<ResultadoGemini> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.', status: 500 };
  if (!(await funcaoIAAtiva(op.admin, op.funcao))) return { ok: false, motivo: 'Esta função de IA está desligada no painel do administrador.', status: 503 };
  const comBusca = !!op.comBusca;
  const primeira = await tentar(op, comBusca);
  if (primeira.ok) return primeira;
  if (comBusca && op.permitirSemBusca && primeira.status === 429) {
    const segunda = await tentar(op, false);
    if (segunda.ok) return segunda;
    return { ok: false, motivo: segunda.motivo, status: segunda.status };
  }
  return { ok: false, motivo: primeira.motivo, status: primeira.status };
}

/** Tira cercas de markdown e faz o parse do JSON devolvido pela IA. */
export function parseJsonIA<T>(texto: string): T | null {
  try {
    const limpo = texto.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '');
    const inicio = limpo.indexOf('{');
    const fim = limpo.lastIndexOf('}');
    return JSON.parse(inicio >= 0 && fim > inicio ? limpo.slice(inicio, fim + 1) : limpo) as T;
  } catch {
    return null;
  }
}

/** Eventos da chamada em streaming (criada em 05/dez/2026 para a barra de
 *  progresso da conversão de prova): o dono subiu um PDF e a tela ficou
 *  "Convertendo..." sem nada para acompanhar — e a rota morria em 60 s.
 *  Com o streaming o texto chega aos poucos e a tela mostra o avanço real. */
export type EventoGeminiStream =
  | { tipo: 'modelo'; modelo: string; tentativa: number }
  | { tipo: 'indisponivel'; modelo: string; status: number }
  | { tipo: 'texto'; parcial: string; acumulado: string };

/** Mesma lógica de chamarGemini (troca de modelo em 429/404/5xx, log por
 *  tentativa), mas lendo a resposta em pedaços (streamGenerateContent/SSE).
 *  Só troca de modelo se a falha acontecer ANTES do primeiro pedaço de
 *  texto; depois disso, devolve o que chegou. `prazo` (timestamp) corta a
 *  leitura e devolve o texto parcial com `incompleto: true`. */
export async function chamarGeminiStream(
  op: Omit<OpcoesGemini, 'comBusca' | 'permitirSemBusca' | 'json'>,
  aoEvento: (e: EventoGeminiStream) => void,
  prazo?: number
): Promise<ResultadoGemini & { incompleto?: boolean }> {
  if (!process.env.GEMINI_API_KEY) return { ok: false, motivo: 'A chave da API do Gemini ainda não foi configurada no servidor.', status: 500 };
  if (!(await funcaoIAAtiva(op.admin, op.funcao))) return { ok: false, motivo: 'Esta função de IA está desligada no painel do administrador.', status: 503 };

  let ultimoStatus = 0;
  let ultimaCota: Cota = { quotaId: null, retrySegundos: null };
  let houve429 = false;
  const extra = (inicio: number) => ({ funcao: op.funcao, userId: op.userId, empresaId: op.empresaId, duracaoMs: Date.now() - inicio });
  const log = (modelo: string, status: number, inicio: number, cota: Cota, mensagem: string | null) =>
    registrar(op.admin, { rota: op.rota, tipo_dado: op.tipoDado, modelo, status, com_busca: false, quota_id: cota.quotaId, retry_segundos: cota.retrySegundos, mensagem }, extra(inicio));
  const semCota: Cota = { quotaId: null, retrySegundos: null };

  let tentativa = 0;
  for (const modelo of MODELOS_GEMINI) {
    if (prazo && Date.now() > prazo) break;
    tentativa += 1;
    aoEvento({ tipo: 'modelo', modelo, tentativa });
    const inicio = Date.now();
    let resp: Response;
    try {
      resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:streamGenerateContent?alt=sse&key=${process.env.GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: op.parts }] }),
      });
    } catch (err) {
      await log(modelo, 0, inicio, semCota, String(err).slice(0, 500));
      ultimoStatus = 0;
      aoEvento({ tipo: 'indisponivel', modelo, status: 0 });
      continue;
    }

    if (!resp.ok || !resp.body) {
      const corpo = await resp.text().catch(() => '');
      const cota = resp.status === 429 ? lerCota(corpo) : semCota;
      if (resp.status === 429) { houve429 = true; ultimaCota = cota; }
      ultimoStatus = resp.status;
      console.error(`Gemini ${op.rota} (${modelo}, stream):`, resp.status, corpo.slice(0, 500));
      await log(modelo, resp.status, inicio, cota, corpo.slice(0, 500));
      if (resp.status === 429 || resp.status === 404 || resp.status >= 500) {
        aoEvento({ tipo: 'indisponivel', modelo, status: resp.status });
        continue;
      }
      return { ok: false, motivo: `A IA não respondeu corretamente (código ${resp.status}).`, status: resp.status };
    }

    // Lê o SSE: cada evento "data: {...}" traz um pedaço do texto.
    const leitor = resp.body.getReader();
    const dec = new TextDecoder();
    let buffer = '';
    let acumulado = '';
    let incompleto = false;
    let erroLeitura: string | null = null;
    try {
      for (;;) {
        if (prazo && Date.now() > prazo) { incompleto = true; await leitor.cancel().catch(() => {}); break; }
        const { done, value } = await leitor.read();
        if (done) break;
        buffer += dec.decode(value, { stream: true });
        let fim: number;
        while ((fim = buffer.indexOf('\n\n')) >= 0) {
          const bloco = buffer.slice(0, fim);
          buffer = buffer.slice(fim + 2);
          const dados = bloco.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
          if (!dados) continue;
          try {
            const json = JSON.parse(dados);
            const parcial: string = (json?.candidates?.[0]?.content?.parts || []).map((p: { text?: string }) => p.text || '').join('');
            if (parcial) {
              acumulado += parcial;
              aoEvento({ tipo: 'texto', parcial, acumulado });
            }
          } catch {
            /* pedaço inválido: ignora */
          }
        }
      }
    } catch (err) {
      erroLeitura = String(err).slice(0, 500);
    }

    await log(modelo, acumulado ? 200 : 502, inicio, semCota, erroLeitura || (incompleto ? 'cortado pelo prazo da rota (texto parcial devolvido)' : null));
    if (!acumulado) {
      ultimoStatus = 502;
      aoEvento({ tipo: 'indisponivel', modelo, status: 502 });
      continue;
    }
    return { ok: true, texto: acumulado, modelo, semBusca: true, grounding: [], incompleto: incompleto || !!erroLeitura };
  }

  if (prazo && Date.now() > prazo) return { ok: false, motivo: 'O tempo máximo da conversão acabou antes de a IA começar a responder. Tente de novo em alguns minutos.', status: 504 };
  if (houve429) return { ok: false, motivo: explicarCota(ultimaCota, false), status: 429 };
  return { ok: false, motivo: 'Nenhum dos modelos de IA respondeu agora (estão sobrecarregados). Tente de novo em alguns minutos.', status: ultimoStatus || 502 };
}
