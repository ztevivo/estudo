// supabase/functions/notification-queue-processor/index.ts
//
// Roda a cada 5 min (agendado via pg_cron — ver supabase/migrations/0003_ajustes.sql). Pega até 50 linhas
// 'pending' da fila `notification_queue`, monta o e-mail com o modelo único (modelo-email.ts), respeita as
// preferências de cada pessoa (desligar aviso, receber na hora ou no resumo diário, textos próprios) e manda
// pelo Brevo. Se a pessoa ligou o Telegram, o aviso também vai para lá.
//
// Segredos da função (Supabase → Edge Functions → Secrets):
//   BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME (opcional), APP_URL (ex.: https://seu-dominio),
//   TELEGRAM_BOT_TOKEN (opcional). SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já vêm prontos.
//
// Para um SEGUNDO provedor de e-mail como reserva: implemente uma função no formato de `enviarViaBrevo`
// e chame dentro de `enviarEmail` quando o Brevo falhar (marcado com TODO).

const VERSAO = '1.0.0';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { VISUAL_MODULO, camposDoAviso, chaveDoAviso, montarEmailAviso, montarResumo, type ModuloEmail, type TextosPessoa, type TipoAviso } from './modelo-email.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY')!;
const BREVO_SENDER_EMAIL = Deno.env.get('BREVO_SENDER_EMAIL')!;
const BREVO_SENDER_NAME = Deno.env.get('BREVO_SENDER_NAME') ?? 'Estudo';
const APP_URL = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
// Telegram como segundo canal. Sem o segredo, o Telegram só fica de fora.
const TELEGRAM_BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';


const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type NotificationQueueRow = {
  id: string;
  type: string;
  recipient_email: string;
  payload: Record<string, unknown> | null;
};

async function enviarViaBrevo(params: { to: string; subject: string; html: string; remetente?: string }): Promise<{ ok: boolean; erro?: string }> {
  try {
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: BREVO_SENDER_EMAIL, name: params.remetente ? `${BREVO_SENDER_NAME} · ${params.remetente}` : BREVO_SENDER_NAME },
        to: [{ email: params.to }],
        subject: params.subject,
        htmlContent: params.html,
      }),
    });

    if (resp.ok) {
      return { ok: true };
    }
    const corpo = await resp.text().catch(() => '');
    return { ok: false, erro: `Brevo ${resp.status}: ${corpo.slice(0, 500)}` };
  } catch (e) {
    console.error('Erro chamando a API do Brevo:', e);
    return { ok: false, erro: `Falha de rede: ${String(e).slice(0, 300)}` };
  }
}

/** Ponto único de envio — tenta o Brevo; se quiser um segundo provedor de
 *  fallback, chame ele aqui dentro quando `sucesso` vier false. */
async function enviarEmail(params: { to: string; subject: string; html: string; remetente?: string }): Promise<{ ok: boolean; erro?: string }> {
  if (!BREVO_API_KEY || !BREVO_SENDER_EMAIL) return { ok: false, erro: 'Secrets BREVO_API_KEY/BREVO_SENDER_EMAIL não configurados' };
  const resultado = await enviarViaBrevo(params);
  if (resultado.ok) return resultado;

  // TODO: fallback pra um segundo provedor, se/quando configurado.
  // Exemplo: if (!resultado.ok) return await enviarViaProviderSecundario(params);

  return resultado;
}

// ---------------- preferências e textos ----------------

type Pessoa = { user_id: string; nome: string };
type Pref = { email: boolean; modo: 'imediato' | 'resumo'; telegram: boolean };

const agoraSP = () => {
  const d = new Date(Date.now() - 3 * 3600_000);
  return { hora: d.getUTCHours(), dia: d.toISOString().slice(0, 10), dataBR: d.toISOString().slice(0, 10).split('-').reverse().join('/') };
};

async function carregarTipos(): Promise<Record<string, TipoAviso & { permite_resumo: boolean }>> {
  const { data } = await supabase.from('notif_tipos').select('chave, modulo, assunto_padrao, titulo_padrao, mensagem_padrao, botao_padrao, fixo, permite_resumo');
  const m: Record<string, TipoAviso & { permite_resumo: boolean }> = {};
  ((data || []) as (TipoAviso & { permite_resumo: boolean })[]).forEach((t) => { m[t.chave] = { ...t, modulo: t.modulo as ModuloEmail }; });
  return m;
}

async function carregarPessoas(emails: string[]): Promise<Record<string, Pessoa>> {
  if (!emails.length) return {};
  const { data } = await supabase.rpc('notif_usuarios_por_email', { p_emails: Array.from(new Set(emails.map((e) => e.toLowerCase()))) });
  const m: Record<string, Pessoa> = {};
  ((data || []) as { email: string; user_id: string; nome: string }[]).forEach((p) => { m[p.email] = { user_id: p.user_id, nome: p.nome }; });
  return m;
}

async function carregarPrefsETextos(userIds: string[]) {
  const prefs: Record<string, Pref> = {};
  const textos: Record<string, TextosPessoa> = {};
  if (!userIds.length) return { prefs, textos };
  const [p, t] = await Promise.all([
    supabase.from('notif_preferencias').select('user_id, chave, email, modo, telegram').in('user_id', userIds),
    supabase.from('notif_textos').select('user_id, chave, assunto, titulo, mensagem, botao').in('user_id', userIds),
  ]);
  ((p.data || []) as (Pref & { user_id: string; chave: string })[]).forEach((x) => { prefs[`${x.user_id}|${x.chave}`] = { email: x.email, modo: x.modo, telegram: x.telegram !== false }; });
  ((t.data || []) as (TextosPessoa & { user_id: string; chave: string })[]).forEach((x) => { textos[`${x.user_id}|${x.chave}`] = x; });
  return { prefs, textos };
}

// ---------------- Telegram ----------------

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Chats ligados e ativos, por user_id. */
async function carregarTelegram(userIds: string[]): Promise<Record<string, number>> {
  const m: Record<string, number> = {};
  if (!TELEGRAM_BOT_TOKEN || !userIds.length) return m;
  const { data } = await supabase.from('notif_telegram').select('user_id, chat_id').in('user_id', userIds).eq('ativo', true).not('chat_id', 'is', null);
  ((data || []) as { user_id: string; chat_id: number }[]).forEach((x) => { m[x.user_id] = x.chat_id; });
  return m;
}

async function enviarTelegram(chatId: number, modulo: string, aviso: { titulo: string; mensagem: string; link: string | null; botao?: string | null }): Promise<{ ok: boolean; erro?: string }> {
  const nomeModulo = VISUAL_MODULO[modulo as ModuloEmail]?.nome ?? 'Estudo';
  const texto = `<b>${escHtml(nomeModulo)}</b> · ${escHtml(aviso.titulo)}\n\n${escHtml(aviso.mensagem).slice(0, 3500)}`;
  const corpo: Record<string, unknown> = { chat_id: chatId, text: texto, parse_mode: 'HTML', disable_web_page_preview: true };
  if (aviso.link && /^https:\/\//.test(aviso.link)) corpo.reply_markup = { inline_keyboard: [[{ text: aviso.botao || 'Abrir', url: aviso.link }]] };
  try {
    const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const j = await r.json();
    if (!j.ok && j.error_code === 403) await supabase.from('notif_telegram').update({ ativo: false, updated_at: new Date().toISOString() }).eq('chat_id', chatId); // bloquearam o bot
    return j.ok ? { ok: true } : { ok: false, erro: String(j.description ?? 'Telegram recusou').slice(0, 300) };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'falha de rede' };
  }
}

type Linha = NotificationQueueRow & { chave?: string | null; user_id?: string | null; created_at?: string };

/** Monta o e-mail de uma linha da fila com o modelo único e os textos da pessoa. */
function montar(row: Linha, tipos: Record<string, TipoAviso & { permite_resumo: boolean }>, pessoa: Pessoa | undefined, textos: Record<string, TextosPessoa>, dataBR: string) {
  const payload = row.payload || {};
  const chave = row.chave || chaveDoAviso(row.type, payload);
  const tipo = tipos[chave] || tipos['geral.aviso'];
  const { vars, link, externo } = camposDoAviso(row.type, payload, pessoa?.nome || '', dataBR);
  if (typeof payload.botao === 'string' && payload.botao) vars.botao = payload.botao;
  const email = montarEmailAviso({
    tipo: { ...tipo, botao_padrao: (typeof payload.botao === 'string' && payload.botao) || tipo.botao_padrao },
    vars, link, externo, appUrl: APP_URL, textos: pessoa ? textos[`${pessoa.user_id}|${tipo.chave}`] : null,
  });
  return { chave: tipo.chave, tipo, email };
}

// ---------------- resumo diário ----------------

async function enviarResumos(tipos: Record<string, TipoAviso & { permite_resumo: boolean }>): Promise<{ resumos: number; itens: number }> {
  const { hora, dia, dataBR } = agoraSP();
  const { data: aguardando } = await supabase.from('notification_queue')
    .select('id, type, recipient_email, payload, chave, user_id, created_at').eq('status', 'aguardando_resumo').order('created_at').limit(500);
  const linhas = (aguardando || []) as Linha[];
  if (!linhas.length) return { resumos: 0, itens: 0 };
  const porPessoa = new Map<string, Linha[]>();
  linhas.forEach((l) => { if (l.user_id) { const a = porPessoa.get(l.user_id) || []; a.push(l); porPessoa.set(l.user_id, a); } });
  const ids = Array.from(porPessoa.keys());
  const { data: cfg } = await supabase.from('notif_config').select('user_id, hora_resumo, ultimo_resumo').in('user_id', ids);
  const config: Record<string, { hora_resumo: number; ultimo_resumo: string | null }> = {};
  ((cfg || []) as { user_id: string; hora_resumo: number; ultimo_resumo: string | null }[]).forEach((c) => { config[c.user_id] = c; });
  const pessoas = await carregarPessoas(linhas.map((l) => l.recipient_email));
  const { textos } = await carregarPrefsETextos(ids);

  let resumos = 0;
  let itens = 0;
  for (const [userId, lista] of porPessoa) {
    const c = config[userId] || { hora_resumo: 8, ultimo_resumo: null };
    if (hora < c.hora_resumo || c.ultimo_resumo === dia) continue;
    const pessoa = pessoas[lista[0].recipient_email.toLowerCase()];
    const montados = lista.map((l) => montar(l, tipos, pessoa, textos, dataBR));
    const resumo = montarResumo({
      nome: pessoa?.nome?.split(' ')[0] || '', dataBR, appUrl: APP_URL,
      itens: montados.map((m) => ({ modulo: m.tipo.modulo, titulo: m.email.titulo, mensagem: m.email.mensagem, link: m.email.link, botao: m.email.botao })),
    });
    const r = await enviarEmail({ to: lista[0].recipient_email, subject: resumo.assunto, html: resumo.html, remetente: 'Resumo diário' });
    if (!r.ok) {
      await supabase.from('notification_queue').update({ erro: `Resumo: ${r.erro ?? 'falha'}` }).in('id', lista.map((l) => l.id));
      continue;
    }
    await supabase.from('notification_queue').update({ status: 'sent', sent_at: new Date().toISOString(), erro: null }).in('id', lista.map((l) => l.id));
    await supabase.from('notif_config').upsert({ user_id: userId, hora_resumo: c.hora_resumo, ultimo_resumo: dia, updated_at: new Date().toISOString() });
    resumos++;
    itens += lista.length;
  }
  return { resumos, itens };
}

Deno.serve(async () => {
  const { data: pendentes, error } = await supabase
    .from('notification_queue')
    .select('id, type, recipient_email, payload, chave, user_id, created_at')
    .eq('status', 'pending')
    .order('created_at')
    .limit(50);

  if (error) {
    return new Response(JSON.stringify({ versao: VERSAO, erro: error.message }), { status: 500 });
  }

  const tipos = await carregarTipos();
  const linhas = (pendentes ?? []) as Linha[];
  const pessoas = await carregarPessoas(linhas.map((l) => l.recipient_email));
  const idsPessoas = Array.from(new Set(Object.values(pessoas).map((p) => p.user_id)));
  const [{ prefs, textos }, chats] = await Promise.all([carregarPrefsETextos(idsPessoas), carregarTelegram(idsPessoas)]);
  const { dataBR } = agoraSP();
  let telegramOk = 0;

  let enviados = 0;
  let falhas = 0;
  let desligados = 0;
  let paraResumo = 0;

  for (const row of linhas) {
    const pessoa = pessoas[row.recipient_email.toLowerCase()];
    const { chave, tipo, email } = montar(row, tipos, pessoa, textos, dataBR);
    const pref = pessoa ? prefs[`${pessoa.user_id}|${chave}`] : undefined;

    // Telegram: sempre na hora (não entra no resumo), independente do e-mail; aviso a aviso pela preferência.
    const chat = pessoa ? chats[pessoa.user_id] : undefined;
    if (chat && (tipo.fixo || !pref || pref.telegram)) {
      const t = await enviarTelegram(chat, tipo.modulo, email);
      await supabase.from('notification_queue').update({ telegram_status: t.ok ? 'sent' : 'failed', telegram_erro: t.ok ? null : t.erro ?? null }).eq('id', row.id);
      if (t.ok) telegramOk++;
    }

    // Quem enfileirou já decidiu que este aviso é só para o Telegram (sem e-mail).
    if (row.payload && row.payload.email === false) {
      await supabase.from('notification_queue').update({ status: 'so_telegram', chave, user_id: pessoa?.user_id ?? null }).eq('id', row.id);
      continue;
    }

    // Preferências só valem para quem tem conta e para avisos que podem ser desligados/resumidos.
    if (pessoa && pref && !tipo.fixo && !pref.email) {
      await supabase.from('notification_queue').update({ status: 'desligado', chave, user_id: pessoa.user_id }).eq('id', row.id);
      desligados++;
      continue;
    }
    if (pessoa && pref && !tipo.fixo && tipo.permite_resumo && pref.modo === 'resumo') {
      await supabase.from('notification_queue').update({ status: 'aguardando_resumo', chave, user_id: pessoa.user_id }).eq('id', row.id);
      paraResumo++;
      continue;
    }

    const resultado = await enviarEmail({ to: row.recipient_email, subject: email.assunto, html: email.html, remetente: tipo.modulo !== 'geral' ? VISUAL_MODULO[tipo.modulo]?.nome : undefined });
    const sucesso = resultado.ok;
    await supabase
      .from('notification_queue')
      .update({ status: sucesso ? 'sent' : 'failed', sent_at: sucesso ? new Date().toISOString() : null, erro: sucesso ? null : resultado.erro ?? null, chave, user_id: pessoa?.user_id ?? null })
      .eq('id', row.id);
    if (sucesso) enviados++;
    else falhas++;
  }

  const r = await enviarResumos(tipos);
  return new Response(JSON.stringify({ versao: VERSAO, enviados, telegram: telegramOk, falhas, desligados, paraResumo, resumos: r.resumos, itensResumo: r.itens, total: linhas.length }), { status: 200 });
});
