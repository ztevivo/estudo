// Similaridade de texto SEM IA (Opção A, confirmada em
// 14/set/2026) — usa trigramas de caracteres + índice de Jaccard.
// Pega enunciados quase idênticos (a banca reaproveitou o texto quase
// palavra por palavra), mas NÃO pega uma questão reescrita com outras
// palavras sobre o mesmo caso — isso ficaria pra uma Opção B com IA
// (Gemini), registrada mas não implementada ainda.

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/[^a-z0-9\s]/g, '') // remove pontuação
    .replace(/\s+/g, ' ')
    .trim();
}

function trigramas(texto: string): Set<string> {
  const t = normalizar(texto);
  const set = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) {
    set.add(t.slice(i, i + 3));
  }
  return set;
}

/** Similaridade entre 0 e 100 — índice de Jaccard sobre os trigramas
 *  de caractere dos dois textos normalizados. */
export function similaridadeTexto(a: string, b: string): number {
  const ta = trigramas(a);
  const tb = trigramas(b);
  if (ta.size === 0 || tb.size === 0) return 0;

  let intersecao = 0;
  ta.forEach((t) => {
    if (tb.has(t)) intersecao++;
  });
  const uniao = ta.size + tb.size - intersecao;
  return uniao === 0 ? 0 : Math.round((intersecao / uniao) * 100);
}

export type ClassificacaoDuplicidade = 'duplicada' | 'possivel_duplicada' | null;

export function classificarSimilaridade(percentual: number): ClassificacaoDuplicidade {
  if (percentual >= 98) return 'duplicada';
  if (percentual >= 80) return 'possivel_duplicada';
  return null;
}
