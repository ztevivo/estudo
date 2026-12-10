/** Separação silábica do português para a margem das folhas de
 *  caligrafia (24/set/2026, pedido de o dono: evitar espaço em branco
 *  no fim das linhas, como se faz à mão na folha de prova).
 *
 *  Regras aplicadas (norma do português):
 *  - Consoante entre vogais vai com a vogal seguinte: ca-sa, ma-ção.
 *  - Duas consoantes: separam-se (par-te, car-ro, pas-so, ex-ce-ção),
 *    exceto encontros inseparáveis: ch, lh, nh e consoante + l/r
 *    (bl, br, cl, cr, dl, dr, fl, fr, gl, gr, pl, pr, tl, tr, vl, vr).
 *  - Três ou mais consoantes: a última (ou o encontro inseparável final)
 *    vai para a sílaba seguinte: trans-for-ma, abs-tra-to, ins-tru-ção.
 *  - "u" de gu/qu antes de e/i não forma sílaba: guer-ra, pe-que-no.
 *  - Por segurança, NUNCA separa vogais vizinhas (evita errar hiato e
 *    ditongo: sa-ú-de fica "saú-de", cai-xa fica certo).
 *  Quem usa garante as outras normas: não deixar uma letra sozinha em
 *  nenhuma das linhas e repetir o hífen em palavras compostas. */

const VOGAIS = new Set('aeiouáàâãéêíóôõúüy'.split(''));
const INSEPARAVEIS = new Set(['ch', 'lh', 'nh', 'bl', 'br', 'cl', 'cr', 'dl', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tl', 'tr', 'vl', 'vr']);

function ehVogal(palavra: string, i: number): boolean {
  const c = palavra[i];
  if (!VOGAIS.has(c)) return false;
  // "u" de gue/gui/que/qui funciona como parte da consoante
  if (c === 'u' && i > 0 && (palavra[i - 1] === 'q' || palavra[i - 1] === 'g') && i + 1 < palavra.length && 'eéêií'.includes(palavra[i + 1])) return false;
  return true;
}

/** Devolve as posições (índices) onde a palavra pode ser separada. */
export function pontosDeSeparacao(palavraOriginal: string): number[] {
  const palavra = palavraOriginal.toLowerCase();
  if (!/^[a-záàâãéêíóôõúüçñy]+$/.test(palavra) || palavra.length < 4) return [];
  // núcleos: início de cada grupo de vogais
  const grupos: { ini: number; fim: number }[] = [];
  for (let i = 0; i < palavra.length; i++) {
    if (ehVogal(palavra, i)) {
      const ini = i;
      while (i + 1 < palavra.length && ehVogal(palavra, i + 1)) i++;
      grupos.push({ ini, fim: i });
    }
  }
  const pontos: number[] = [];
  for (let g = 0; g < grupos.length - 1; g++) {
    const a = grupos[g].fim + 1;          // primeira consoante depois da vogal
    const b = grupos[g + 1].ini;          // vogal seguinte
    const cons = palavra.slice(a, b);
    if (cons.length === 0) continue;      // vogais vizinhas: não separa
    let corte: number;
    if (cons.length === 1) corte = a;
    else {
      const ultimas2 = cons.slice(-2);
      corte = INSEPARAVEIS.has(ultimas2) ? b - 2 : b - 1;
      // qu/gu: o "u" já foi tratado como consoante; "qu" + vogal fica junto
      if (cons.endsWith('qu') || cons.endsWith('gu')) corte = b - 2;
    }
    if (corte > 0 && corte < palavra.length) pontos.push(corte);
  }
  return pontos;
}

/** Tenta partir `palavra` para caber em `larguraDisponivel`. Devolve a
 *  primeira parte (já com hífen) e o resto, ou null se não der — sem
 *  deixar uma letra sozinha em nenhuma das linhas. Palavra composta
 *  ("tornaram-se") separa no próprio hífen, repetindo-o na linha de
 *  baixo ("tornaram-" / "-se"), como manda a norma. */
export function hifenizar(palavra: string, cabe: (trecho: string) => boolean): { antes: string; depois: string } | null {
  const m = palavra.match(/^([^A-Za-zÀ-ÿ]*)(.*?)([^A-Za-zÀ-ÿ-]*)$/);
  if (!m) return null;
  const [, pre, nucleo, pos] = m;

  // Palavra composta: separa no hífen existente (de trás pra frente)
  if (nucleo.includes('-')) {
    const partes = nucleo.split('-');
    for (let k = partes.length - 1; k >= 1; k--) {
      const antes = `${pre}${partes.slice(0, k).join('-')}-`;
      if (cabe(antes)) return { antes, depois: `-${partes.slice(k).join('-')}${pos}` };
    }
    return null;
  }

  const pontos = pontosDeSeparacao(nucleo).filter((p) => p >= 2 && nucleo.length - p >= 2);
  for (let k = pontos.length - 1; k >= 0; k--) {
    const antes = `${pre}${nucleo.slice(0, pontos[k])}-`;
    if (cabe(antes)) return { antes, depois: `${nucleo.slice(pontos[k])}${pos}` };
  }
  return null;
}
