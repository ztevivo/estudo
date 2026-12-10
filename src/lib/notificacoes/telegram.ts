// Telegram como canal de notificações de todos os módulos (nov12). Usado pelas rotas do servidor
// (/api/notificacoes/telegram/*). O token fica só em TELEGRAM_BOT_TOKEN (variável de ambiente), nunca no código.
// A função notification-queue-processor tem a sua própria cópia do envio (segredo TELEGRAM_BOT_TOKEN lá também).

export const tokenBot = () => process.env.TELEGRAM_BOT_TOKEN || '';

/** Chama um método da Bot API. Devolve { ok, result?, description? } como o Telegram. */
export async function telegram<T = unknown>(metodo: string, corpo: Record<string, unknown> = {}): Promise<{ ok: boolean; result?: T; description?: string }> {
  const token = tokenBot();
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN não configurado.' };
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${metodo}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), cache: 'no-store',
    });
    return await r.json();
  } catch (e) {
    return { ok: false, description: e instanceof Error ? e.message : 'Falha de rede.' };
  }
}

export const escaparHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Código de vínculo: 10 caracteres hexadecimais em maiúsculas (gerado por notif_telegram_codigo). */
export const CODIGO_VALIDO = /^[0-9A-F]{10}$/;
