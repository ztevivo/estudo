import { supabase } from './client';

export interface UserNotification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  created_at: string;
}

/**
 * Registra que um e-mail deveria ser enviado, para quando um serviço de envio
 * (Resend ou similar) estiver configurado. Não envia nada de verdade ainda —
 * só guarda a intenção, pronta para ser processada no futuro.
 */
export async function queueNotification(
  type: string,
  recipientEmail: string,
  payload?: Record<string, unknown>
): Promise<void> {
  const { error } = await supabase.from('notification_queue').insert([
    { type, recipient_email: recipientEmail, payload: payload || {} },
  ]);

  if (error) {
    // Não é crítico o suficiente para interromper o fluxo do usuário —
    // só registramos no console para investigar depois, se necessário.
    console.error('Error queueing notification:', error);
  }
}

/** Notificações DENTRO do sistema (sino) da pessoa logada, mais recentes primeiro. */
export async function getMyNotifications(): Promise<UserNotification[]> {
  const { data, error } = await supabase
    .from('user_notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    console.error('Error fetching notifications:', error);
    return [];
  }
  return data || [];
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.from('user_notifications').update({ read: true }).eq('id', id);
  if (error) console.error('Error marking notification as read:', error);
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await supabase.from('user_notifications').update({ read: true }).eq('read', false);
  if (error) console.error('Error marking all notifications as read:', error);
}
