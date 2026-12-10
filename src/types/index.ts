// Tipos compartilhados fora do Estudo (perfil da conta).
// Os tipos do Estudo ficam em src/types/estudo.ts.

export interface Profile {
  id: string;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  role: 'admin' | 'user';
  created_at: string;
}

export interface UpdateProfileInput {
  display_name?: string;
  avatar_url?: string | null;
}

export type ToastType = 'success' | 'error' | 'info';
