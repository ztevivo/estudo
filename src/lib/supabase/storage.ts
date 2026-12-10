import { supabase } from './client';

/** Bucket público de imagens (fotos de perfil e imagens de concursos, cargos e questões).
 *  Criado em supabase/migrations/0003_ajustes.sql; cada pessoa grava só na própria pasta. */
const BUCKET = 'avatars';

/** Envia uma imagem para o Supabase Storage e devolve a URL pública. */
export async function uploadImage(file: File, folder: 'profile' | 'concursos' | 'cargos' | 'questoes' = 'profile'): Promise<string> {
  const ext = file.name.split('.').pop() || 'jpg';
  const { data: u } = await supabase.auth.getUser();
  const path = `${folder}/${u.user?.id ?? 'anon'}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });

  if (error) {
    console.error('Error uploading image:', error);
    throw error;
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

// Arquivos do Estudo (PDFs de edital, prova, gabarito, comprovantes…) ficam num bucket próprio.
const ESTUDO_BUCKET = 'estudo-arquivos';

export async function uploadEstudoArquivo(
  file: File,
  folder: 'editais' | 'provas' | 'gabaritos' | 'checklist' | 'correcoes-mentor' | 'caligrafia' | 'espelhos-banca' | 'redacoes-manuscritas' | 'acervo' | 'comprovantes'
): Promise<string> {
  const ext = file.name.split('.').pop() || 'pdf';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(ESTUDO_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });

  if (error) {
    console.error('Error uploading arquivo do Estudo:', error);
    throw error;
  }

  const { data } = supabase.storage.from(ESTUDO_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
