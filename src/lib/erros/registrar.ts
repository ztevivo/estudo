// Registro de erros do app (out15). Grava em public.app_erros pela função registrar_erro_app,
// que soma ocorrências do mesmo erro e tem freio por pessoa. Aqui no navegador também há freio:
// o mesmo erro só é enviado 1 vez a cada 60 s e no máximo 40 envios por carregamento de página.
// Nunca lança exceção nem usa console.error (evita laço com a captura do console).

import { supabase } from '@/lib/supabase/client';

export type OrigemErro = 'tela' | 'console' | 'promessa' | 'servidor';

interface DadosErro {
  origem: OrigemErro;
  mensagem: string;
  detalhe?: string | null;
  contexto?: Record<string, unknown> | null;
}

const IGNORAR = [
  /ResizeObserver loop/i,
  /AbortError|The user aborted a request|signal is aborted/i,
  /NEXT_REDIRECT|NEXT_NOT_FOUND/,
  /Loading chunk [\d]+ failed|ChunkLoadError/i, // deploy novo com a aba antiga aberta: recarregar resolve
  /^Warning: /, // avisos do React em desenvolvimento
  /Non-Error promise rejection captured/i,
  /registrar_erro_app/,
];

const enviadosRecentes = new Map<string, number>();
let enviadosNestaPagina = 0;
const LIMITE_POR_PAGINA = 40;
const JANELA_MS = 60_000;

/** Primeiro segmento da rota = módulo (estudo, settings…). */
export function moduloDaRota(rota: string): string {
  const seg = rota.split('?')[0].split('/').filter(Boolean)[0] || 'inicio';
  const nomes: Record<string, string> = {
    v: 'vitrine', p: 'publico', c: 'publico',
  };
  return nomes[seg] || seg;
}

/** Texto legível de qualquer coisa que tenha sido lançada ou logada. */
export function textoDoErro(e: unknown): { mensagem: string; detalhe: string | null } {
  if (e instanceof Error) return { mensagem: e.message || e.name, detalhe: e.stack || null };
  if (e && typeof e === 'object') {
    const o = e as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    if (typeof o.message === 'string') {
      // Erro do Supabase/PostgREST: { message, details, hint, code }
      const extra = [o.code && `código ${String(o.code)}`, o.details && String(o.details), o.hint && String(o.hint)].filter(Boolean).join(' · ');
      return { mensagem: o.message, detalhe: extra || null };
    }
    try { return { mensagem: JSON.stringify(e).slice(0, 500), detalhe: null }; } catch { /* circular */ }
  }
  return { mensagem: String(e), detalhe: null };
}

export function registrarErro(d: DadosErro): void {
  try {
    if (typeof window === 'undefined') return;
    const mensagem = (d.mensagem || '').trim().slice(0, 1000);
    if (!mensagem || IGNORAR.some((r) => r.test(mensagem))) return;
    if (enviadosNestaPagina >= LIMITE_POR_PAGINA) return;
    const rota = window.location.pathname;
    const chave = `${d.origem}|${rota}|${mensagem}`;
    const agora = Date.now();
    const ultimo = enviadosRecentes.get(chave);
    if (ultimo && agora - ultimo < JANELA_MS) return;
    enviadosRecentes.set(chave, agora);
    enviadosNestaPagina++;
    void supabase.rpc('registrar_erro_app', {
      p_origem: d.origem,
      p_mensagem: mensagem,
      p_modulo: moduloDaRota(rota),
      p_rota: rota + window.location.search,
      p_detalhe: d.detalhe ? d.detalhe.slice(0, 4000) : null,
      p_contexto: d.contexto || null,
      p_user_agent: navigator.userAgent.slice(0, 300),
    }).then(() => undefined, () => undefined);
  } catch {
    /* registrar erro nunca pode quebrar a tela */
  }
}
