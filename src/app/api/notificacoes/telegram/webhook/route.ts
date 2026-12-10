import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { CODIGO_VALIDO, escaparHtml, telegram } from '@/lib/notificacoes/telegram';

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

type Atualizacao = { message?: { text?: string; chat: { id: number; type: string }; from?: { first_name?: string; username?: string } } };

const AJUDA = 'Comandos: /start &lt;código&gt; liga este chat à sua conta do Estudo · /status mostra se está ligado · /parar deixa de receber aqui.';

/**
 * Webhook do bot de notificações (nov12). O Telegram chama esta rota a cada mensagem enviada ao bot.
 * Só aceita pedidos com o cabeçalho X-Telegram-Bot-Api-Secret-Token igual a TELEGRAM_WEBHOOK_SECRET
 * (registrado por /api/notificacoes/telegram/configurar). Responde sempre 200 para o Telegram não repetir.
 */
export async function POST(req: NextRequest) {
  const segredo = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!segredo || req.headers.get('x-telegram-bot-api-secret-token') !== segredo) return NextResponse.json({ ok: false }, { status: 401 });
  let upd: Atualizacao;
  try { upd = await req.json(); } catch { return NextResponse.json({ ok: true }); }
  const msg = upd.message;
  if (!msg?.text || msg.chat.type !== 'private') return NextResponse.json({ ok: true });
  const chatId = msg.chat.id;
  const [cmd, arg] = msg.text.trim().split(/\s+/, 2);
  const responder = (texto: string) => telegram('sendMessage', { chat_id: chatId, text: texto, parse_mode: 'HTML', disable_web_page_preview: true });

  if (cmd === '/start' && arg) {
    const codigo = arg.toUpperCase();
    if (!CODIGO_VALIDO.test(codigo)) { await responder('Código inválido. Gere um novo em Configurações → Notificações → Telegram.'); return NextResponse.json({ ok: true }); }
    const { data: linha } = await supabaseAdmin.from('notif_telegram').select('user_id, codigo_expira').eq('codigo', codigo).maybeSingle();
    if (!linha || !linha.codigo_expira || new Date(linha.codigo_expira).getTime() < Date.now()) {
      await responder('Este código expirou ou não existe. Gere um novo em Configurações → Notificações → Telegram (vale 15 minutos).');
      return NextResponse.json({ ok: true });
    }
    // um chat só pode estar ligado a uma conta: solta de outra, se houver
    await supabaseAdmin.from('notif_telegram').update({ chat_id: null, ativo: false, updated_at: new Date().toISOString() }).eq('chat_id', chatId).neq('user_id', linha.user_id);
    const nome = msg.from?.username ? `@${msg.from.username}` : msg.from?.first_name || null;
    const { error } = await supabaseAdmin.from('notif_telegram').update({
      chat_id: chatId, nome_telegram: nome, ativo: true, vinculado_em: new Date().toISOString(), codigo: null, codigo_expira: null, updated_at: new Date().toISOString(),
    }).eq('user_id', linha.user_id);
    await responder(error ? 'Não consegui ligar agora. Tente de novo em instantes.' : `✅ Pronto${nome ? `, ${escaparHtml(nome)}` : ''}! Este chat vai receber os avisos do Estudo (todos os módulos). Você escolhe quais em Configurações → Notificações.\n\n${AJUDA}`);
    return NextResponse.json({ ok: true });
  }

  const { data: atual } = await supabaseAdmin.from('notif_telegram').select('user_id, ativo').eq('chat_id', chatId).maybeSingle();
  if (cmd === '/parar') {
    if (atual) await supabaseAdmin.from('notif_telegram').update({ ativo: false, updated_at: new Date().toISOString() }).eq('chat_id', chatId);
    await responder(atual ? 'Pausado. Para voltar a receber, ligue o Telegram em Configurações → Notificações.' : 'Este chat não está ligado a nenhuma conta.');
  } else if (cmd === '/status') {
    await responder(!atual ? 'Este chat não está ligado a nenhuma conta. Gere o código em Configurações → Notificações → Telegram.' : atual.ativo ? 'Ligado: os avisos chegam aqui.' : 'Ligado à conta, mas pausado.');
  } else {
    await responder(atual ? AJUDA : `Olá! Para receber os avisos do Estudo aqui, abra Configurações → Notificações → Telegram e toque em “Ligar Telegram”.\n\n${AJUDA}`);
  }
  return NextResponse.json({ ok: true });
}
