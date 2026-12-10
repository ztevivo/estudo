import { supabase } from './client';

/** Retorna o ID do usuário logado, ou null se ninguém estiver logado (não lança erro). */
export async function getCurrentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id || null;
}

/** Retorna o ID do usuário logado, ou lança erro se ninguém estiver logado. */
export async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    throw new Error('Você precisa estar logado para fazer isso.');
  }
  return data.user.id;
}

/**
 * Procura, de forma segura, se já existe uma conta cadastrada com esse e-mail.
 * Usado para vincular automaticamente um "amigo" que também é usuário do sistema.
 */
export async function findUserIdByEmail(email: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('find_user_id_by_email', { lookup_email: email });
  if (error) {
    console.error('Error looking up user by email:', error);
    return null;
  }
  return data || null;
}

export type PerfilPublico = { userId: string; displayName: string | null; avatarUrl: string | null; email: string };

/**
 * Igual ao `findUserIdByEmail`, mas traz também nome de exibição e foto —
 * usado no formulário de adicionar amigo, pra já pré-preencher os dados
 * reais da pessoa quando ela também tem conta no sistema, em vez de só
 * vincular o ID por baixo dos panos sem mostrar nada.
 */
export async function buscarPerfilPublicoPorEmail(email: string): Promise<PerfilPublico | null> {
  const { data, error } = await supabase.rpc('buscar_perfil_publico_por_email', { lookup_email: email });
  if (error) {
    console.error('Error looking up public profile by email:', error);
    return null;
  }
  const linha = data?.[0];
  if (!linha) return null;
  return { userId: linha.user_id, displayName: linha.display_name, avatarUrl: linha.avatar_url, email: linha.email };
}
