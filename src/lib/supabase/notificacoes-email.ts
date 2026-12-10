// Preferências e textos dos e-mails de notificação (out17). Cada pessoa só vê e altera os próprios.

import { supabase } from './client';
import type { ModuloEmail } from '@/lib/notificacoes/modelo-email';

export interface TipoNotif {
  chave: string;
  modulo: ModuloEmail;
  nome: string;
  descricao: string;
  assunto_padrao: string;
  titulo_padrao: string;
  mensagem_padrao: string;
  botao_padrao: string | null;
  campos: string[];
  fixo: boolean;
  permite_resumo: boolean;
  ordem: number;
}
export interface PrefNotif { chave: string; email: boolean; modo: 'imediato' | 'resumo'; telegram?: boolean }
export interface TextoNotif { chave: string; assunto: string | null; titulo: string | null; mensagem: string | null; botao: string | null }
export interface EmailEnviado { id: string; chave: string; status: string; assunto: string; created_at: string; sent_at: string | null }

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Faça login de novo.');
  return data.user.id;
}

export async function carregarNotificacoes(): Promise<{ tipos: TipoNotif[]; prefs: Record<string, PrefNotif>; textos: Record<string, TextoNotif>; horaResumo: number; email: string }> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('Faça login de novo.');
  const [t, p, x, c] = await Promise.all([
    supabase.from('notif_tipos').select('*').order('ordem'),
    supabase.from('notif_preferencias').select('chave, email, modo, telegram').eq('user_id', u.user.id),
    supabase.from('notif_textos').select('chave, assunto, titulo, mensagem, botao').eq('user_id', u.user.id),
    supabase.from('notif_config').select('hora_resumo').eq('user_id', u.user.id).maybeSingle(),
  ]);
  if (t.error) throw new Error(t.error.message);
  const prefs: Record<string, PrefNotif> = {};
  ((p.data || []) as PrefNotif[]).forEach((r) => { prefs[r.chave] = r; });
  const textos: Record<string, TextoNotif> = {};
  ((x.data || []) as TextoNotif[]).forEach((r) => { textos[r.chave] = r; });
  return { tipos: (t.data || []) as TipoNotif[], prefs, textos, horaResumo: (c.data as { hora_resumo: number } | null)?.hora_resumo ?? 8, email: u.user.email || '' };
}

export async function salvarPreferencia(chave: string, d: { email: boolean; modo: 'imediato' | 'resumo'; telegram?: boolean }): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase.from('notif_preferencias').upsert({ user_id, chave, ...d, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function salvarHoraResumo(hora: number): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase.from('notif_config').upsert({ user_id, hora_resumo: hora, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Textos vazios = volta ao padrão do aviso. */
export async function salvarTextos(chave: string, d: Omit<TextoNotif, 'chave'>): Promise<void> {
  const user_id = await uid();
  const limpo = (v: string | null) => (v && v.trim() ? v.trim() : null);
  const { error } = await supabase.from('notif_textos').upsert({
    user_id, chave, assunto: limpo(d.assunto), titulo: limpo(d.titulo), mensagem: limpo(d.mensagem), botao: limpo(d.botao), updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function meusEmails(limite = 30): Promise<EmailEnviado[]> {
  const { data, error } = await supabase.rpc('notif_meus_emails', { p_limite: limite });
  if (error) return [];
  return (data || []) as EmailEnviado[];
}

/** Coloca um e-mail de teste na fila para a própria pessoa (sai em até 5 minutos, com as preferências dela). */
export async function enviarTeste(email: string, chave: string, nomeAviso: string): Promise<void> {
  const { error } = await supabase.from('notification_queue').insert([{
    id: crypto.randomUUID(),
    type: 'teste',
    recipient_email: email,
    payload: { subtipo: chave, titulo: `Teste — ${nomeAviso}`, mensagem: 'Este é um e-mail de teste do Estudo para você conferir o visual e o texto deste aviso.', resposta: 'Este é um e-mail de teste do Estudo.', assunto: 'teste', empresa: 'Empresa de teste', papel: 'Gestor', participante: 'Alguém', link: '/settings/notificacoes', botao: 'Abrir notificações' },
  }]);
  if (error) throw new Error(error.message);
}

// ---------- Telegram (nov12): segundo canal, para os avisos de todos os módulos ----------

export interface VinculoTelegram { ligado: boolean; ativo: boolean; nome: string | null; desde: string | null }

export async function meuTelegram(): Promise<VinculoTelegram> {
  const { data } = await supabase.from('notif_telegram').select('chat_id, ativo, nome_telegram, vinculado_em').maybeSingle();
  const d = data as { chat_id: number | null; ativo: boolean; nome_telegram: string | null; vinculado_em: string | null } | null;
  return { ligado: !!d?.chat_id, ativo: !!d?.ativo, nome: d?.nome_telegram ?? null, desde: d?.vinculado_em ?? null };
}

/** Código de 15 minutos para mandar ao bot (/start <código>). */
export async function codigoTelegram(): Promise<string> {
  const { data, error } = await supabase.rpc('notif_telegram_codigo');
  if (error) throw new Error(error.message);
  return data as string;
}

export async function ativarTelegram(ativo: boolean): Promise<void> {
  const { error } = await supabase.rpc('notif_telegram_ativar', { p_ativo: ativo });
  if (error) throw new Error(error.message);
}

export async function desvincularTelegram(): Promise<void> {
  const { error } = await supabase.rpc('notif_telegram_desvincular');
  if (error) throw new Error(error.message);
}

/** @ do bot (vem do Telegram pela rota do servidor) e se o token está configurado. */
export async function botTelegram(): Promise<{ configurado: boolean; usuario: string | null }> {
  try { const r = await fetch('/api/notificacoes/telegram/configurar'); return await r.json(); } catch { return { configurado: false, usuario: null }; }
}

/** Registra o webhook do bot neste site (precisa estar logado). */
export async function configurarBotTelegram(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch('/api/notificacoes/telegram/configurar', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
  const j = await r.json().catch(() => ({ ok: false, motivo: 'Resposta inválida.' }));
  if (!j.ok) throw new Error(j.motivo || 'Não foi possível configurar o bot.');
}
