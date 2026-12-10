import { supabase } from './client';
import { getConteudoProgramatico, updateConteudoItem } from './estudo';
import type { ConteudoItem } from '@/types/estudo';

/** Blocos sugeridos sempre no seletor de bloco da disciplina — pedido
 *  em 02/out/2026 ("quando eu seleciono o item do conteúdo
 *  programático já quero que seja preenchido qual regra ela faz parte,
 *  se é conhecimento básico ou específico"). */
export const BLOCOS_PADRAO = ['Conhecimentos Básicos', 'Conhecimentos Específicos'];

/** Normaliza o nome de um bloco/regra pra comparação: minúsculas, sem
 *  acento, espaços colapsados e tolerante a singular/plural palavra a
 *  palavra ("Conhecimento Básico" == "Conhecimentos Básicos",
 *  "Legislação" == "Legislações", "Geral" == "Gerais"). */
export function normalizarNomeBloco(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(singularizar)
    .join(' ');
}

function singularizar(p: string): string {
  if (p.length <= 3) return p;
  if (/(oes|aes|aos)$/.test(p)) return p.slice(0, -3) + 'ao';
  if (/ais$/.test(p)) return p.slice(0, -3) + 'al';
  if (/eis$/.test(p)) return p.slice(0, -3) + 'el';
  if (/ois$/.test(p)) return p.slice(0, -3) + 'ol';
  if (/(res|zes)$/.test(p)) return p.slice(0, -2);
  if (p.endsWith('s') && !p.endsWith('ss')) return p.slice(0, -1);
  return p;
}

/** Lista de blocos distintos (texto original da 1ª ocorrência) usados
 *  nas disciplinas de 1º nível. */
export function blocosDasDisciplinas(itens: Pick<ConteudoItem, 'parent_id' | 'grupo'>[]): string[] {
  const vistos = new Map<string, string>();
  for (const it of itens) {
    if (it.parent_id || !it.grupo?.trim()) continue;
    const n = normalizarNomeBloco(it.grupo);
    if (!vistos.has(n)) vistos.set(n, it.grupo.trim());
  }
  return Array.from(vistos.values());
}

/** Sincroniza os vínculos regra↔disciplina a partir do bloco (grupo)
 *  de cada disciplina do cargo. Pra cada fase do cargo, cada regra
 *  cujo nome normalizado bate com um bloco existente:
 *   - recebe TODAS as disciplinas desse bloco (insere os vínculos que
 *     faltam);
 *   - perde as disciplinas cujo bloco é OUTRO (disciplina sem bloco não
 *     é removida — pode ter sido marcada à mão).
 *  Regras cujo nome não bate com nenhum bloco não são tocadas. */
export async function sincronizarRegrasPorGrupo(cargoId: string): Promise<void> {
  const itens = await getConteudoProgramatico(cargoId);
  const disciplinas = itens.filter((i) => !i.parent_id);

  // grupo normalizado -> ids das disciplinas
  const porGrupo = new Map<string, string[]>();
  for (const d of disciplinas) {
    const n = normalizarNomeBloco(d.grupo);
    if (!n) continue;
    porGrupo.set(n, [...(porGrupo.get(n) || []), d.id]);
  }
  if (porGrupo.size === 0) return;

  const { data: fases, error: errFases } = await supabase.from('estudo_fase').select('id').eq('cargo_id', cargoId);
  if (errFases) {
    console.error('Erro buscando fases pra sincronizar blocos:', errFases);
    return;
  }
  const faseIds = (fases || []).map((f) => f.id as string);
  if (faseIds.length === 0) return;

  const { data: regras, error: errRegras } = await supabase.from('estudo_fase_regra_aprovacao').select('id, nome').in('fase_id', faseIds);
  if (errRegras) {
    console.error('Erro buscando regras pra sincronizar blocos:', errRegras);
    return;
  }
  const regrasAlvo = (regras || []).filter((r) => porGrupo.has(normalizarNomeBloco(r.nome as string)));
  if (regrasAlvo.length === 0) return;

  const { data: vinculos } = await supabase
    .from('estudo_fase_regra_materia')
    .select('regra_id, materia_id')
    .in('regra_id', regrasAlvo.map((r) => r.id as string));

  for (const regra of regrasAlvo) {
    const grupoRegra = normalizarNomeBloco(regra.nome as string);
    const doGrupo = porGrupo.get(grupoRegra) || [];
    const atuais = new Set((vinculos || []).filter((v) => v.regra_id === regra.id).map((v) => v.materia_id as string));

    const faltando = doGrupo.filter((id) => !atuais.has(id));
    if (faltando.length > 0) {
      const { error } = await supabase
        .from('estudo_fase_regra_materia')
        .insert(faltando.map((materia_id) => ({ regra_id: regra.id, materia_id })));
      if (error) console.error('Erro vinculando disciplinas do bloco à regra:', error);
    }

    const deOutroBloco = disciplinas
      .filter((d) => atuais.has(d.id))
      .filter((d) => {
        const n = normalizarNomeBloco(d.grupo);
        return n !== '' && n !== grupoRegra;
      })
      .map((d) => d.id);
    if (deOutroBloco.length > 0) {
      const { error } = await supabase.from('estudo_fase_regra_materia').delete().eq('regra_id', regra.id).in('materia_id', deOutroBloco);
      if (error) console.error('Erro desvinculando disciplinas de outro bloco:', error);
    }
  }
}

/** Depois de importar o Markdown, aplica o bloco ("# Conhecimentos
 *  Básicos") nas disciplinas "##" correspondentes — casando pelo texto
 *  da disciplina de 1º nível (vale também pras reaproveitadas). */
export async function aplicarGruposImportados(
  cargoId: string,
  itens: { texto: string; nivel: number; grupo?: string | null }[]
): Promise<number> {
  const grupoPorTexto = new Map<string, string>();
  for (const it of itens) {
    if (it.nivel === 2 && it.grupo?.trim()) grupoPorTexto.set(it.texto.trim().toLowerCase(), it.grupo.trim());
  }
  if (grupoPorTexto.size === 0) return 0;

  const existentes = await getConteudoProgramatico(cargoId);
  let atualizados = 0;
  for (const d of existentes) {
    if (d.parent_id) continue;
    const grupo = grupoPorTexto.get(d.texto.trim().toLowerCase());
    if (grupo && grupo !== d.grupo) {
      await updateConteudoItem(d.id, { grupo });
      atualizados++;
    }
  }
  return atualizados;
}
