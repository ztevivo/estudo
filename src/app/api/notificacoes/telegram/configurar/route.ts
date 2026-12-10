import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { telegram, tokenBot } from '@/lib/notificacoes/telegram';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

/**
 * Estado do bot de notificações (nov12).
 * GET  → { configurado, usuario } — o @ do bot vem do próprio Telegram (getMe); nada de token na tela.
 * POST (Authorization: Bearer <token do usuário>) → registra o webhook deste site no Telegram (setWebhook com
 *       o segredo TELEGRAM_WEBHOOK_SECRET). Pode ser chamado de novo sem problema (só regrava o mesmo endereço).
 */
export async function GET() {
  if (!tokenBot()) return NextResponse.json({ configurado: false, usuario: null });
  const me = await telegram<{ username: string }>('getMe');
  return NextResponse.json({ configurado: me.ok, usuario: me.result?.username ?? null }, { headers: { 'Cache-Control': 's-maxage=3600' } });
}

export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return NextResponse.json({ ok: false, motivo: 'Entre de novo.' }, { status: 401 });
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ ok: false, motivo: 'Sessão expirada.' }, { status: 401 });
  const segredo = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!tokenBot() || !segredo) return NextResponse.json({ ok: false, motivo: 'Faltam TELEGRAM_BOT_TOKEN e/ou TELEGRAM_WEBHOOK_SECRET nas variáveis da Vercel.' }, { status: 400 });
  const url = `${req.nextUrl.origin}/api/notificacoes/telegram/webhook`;
  const r = await telegram('setWebhook', { url, secret_token: segredo, allowed_updates: ['message'], drop_pending_updates: true });
  if (r.ok) await telegram('setMyCommands', { commands: [{ command: 'status', description: 'Ver se este chat recebe os avisos' }, { command: 'parar', description: 'Pausar os avisos aqui' }] });
  return NextResponse.json({ ok: r.ok, motivo: r.ok ? null : r.description ?? 'O Telegram recusou.' });
}
