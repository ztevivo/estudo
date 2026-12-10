/** Catálogo padrão de concursos (02/out/2026, pedido do dono).
 *  O admin cadastra e revisa concursos na própria conta e publica no
 *  catálogo; qualquer usuário do módulo importa com um clique e recebe
 *  uma CÓPIA de tudo que vem do edital (etapas, conteúdo, regras,
 *  questões...). Plano de estudos, tentativas e resultados não vêm —
 *  isso cada usuário gera. Toda a lógica está nas RPCs do banco. */

import { supabase } from './client';
import type { CatalogoConcurso } from '@/types/estudo';

/** Mensagens que o próprio banco já escreve em pt-BR (raise exception)
 *  passam direto; erros técnicos viram uma frase amigável. */
function mensagemAmigavel(error: { message?: string; code?: string } | null, padrao: string): string {
  const msg = (error?.message || '').trim();
  if (!msg) return padrao;
  if (error?.code === 'P0001') return msg; // raise exception das RPCs
  if (/jwt|not authenticated|auth/i.test(msg)) return 'Sua sessão expirou. Entre de novo e tente outra vez.';
  if (/permission denied/i.test(msg)) return 'Você não tem permissão para fazer isso.';
  if (/failed to fetch|network/i.test(msg)) return 'Sem conexão no momento. Tente de novo em instantes.';
  return padrao;
}

export async function listarCatalogo(): Promise<CatalogoConcurso[]> {
  const { data, error } = await supabase.rpc('estudo_catalogo_listar');
  if (error) {
    console.error('Erro listando catálogo de concursos:', error);
    throw new Error(mensagemAmigavel(error, 'Não deu pra carregar o catálogo agora. Tente de novo em instantes.'));
  }
  return Array.isArray(data) ? (data as CatalogoConcurso[]) : [];
}

/** Importa o concurso (todos os cargos, ou só os escolhidos) e devolve o
 *  id do concurso NA CONTA do usuário — se ele já tinha importado, a
 *  cópia é reaproveitada e só os cargos que faltam são acrescentados. */
export async function importarDoCatalogo(concursoId: string, cargoIds?: string[] | null): Promise<string> {
  const { data, error } = await supabase.rpc('estudo_catalogo_importar', {
    p_concurso: concursoId,
    p_cargos: cargoIds && cargoIds.length > 0 ? cargoIds : null,
  });
  if (error || !data) {
    console.error('Erro importando do catálogo:', error);
    throw new Error(mensagemAmigavel(error, 'Não deu pra adicionar o concurso agora. Tente de novo em instantes.'));
  }
  return data as string;
}

/** Só admin. Publicar de novo um já publicado marca "atualizado em". */
export async function publicarNoCatalogo(concursoId: string, publicar: boolean): Promise<void> {
  const { error } = await supabase.rpc('estudo_catalogo_publicar', { p_concurso: concursoId, p_publicar: publicar });
  if (error) {
    console.error('Erro publicando no catálogo:', error);
    throw new Error(mensagemAmigavel(error, publicar ? 'Não deu pra publicar agora.' : 'Não deu pra tirar do catálogo agora.'));
  }
}
