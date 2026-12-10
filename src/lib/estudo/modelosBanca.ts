/** Helpers dos modelos de avaliação por banca (02/out/2026): UFs,
 *  sugestão de UF/nome a partir do concurso e ordenação das listas. */

import { normalizarTexto } from '@/lib/estudo/parseMarkdownRegrasProva';
import type { ModeloAvaliacao } from '@/types/estudo';

export const UFS: { sigla: string; nome: string }[] = [
  { sigla: 'AC', nome: 'Acre' }, { sigla: 'AL', nome: 'Alagoas' }, { sigla: 'AP', nome: 'Amapá' },
  { sigla: 'AM', nome: 'Amazonas' }, { sigla: 'BA', nome: 'Bahia' }, { sigla: 'CE', nome: 'Ceará' },
  { sigla: 'DF', nome: 'Distrito Federal' }, { sigla: 'ES', nome: 'Espírito Santo' }, { sigla: 'GO', nome: 'Goiás' },
  { sigla: 'MA', nome: 'Maranhão' }, { sigla: 'MT', nome: 'Mato Grosso' }, { sigla: 'MS', nome: 'Mato Grosso do Sul' },
  { sigla: 'MG', nome: 'Minas Gerais' }, { sigla: 'PA', nome: 'Pará' }, { sigla: 'PB', nome: 'Paraíba' },
  { sigla: 'PR', nome: 'Paraná' }, { sigla: 'PE', nome: 'Pernambuco' }, { sigla: 'PI', nome: 'Piauí' },
  { sigla: 'RJ', nome: 'Rio de Janeiro' }, { sigla: 'RN', nome: 'Rio Grande do Norte' }, { sigla: 'RS', nome: 'Rio Grande do Sul' },
  { sigla: 'RO', nome: 'Rondônia' }, { sigla: 'RR', nome: 'Roraima' }, { sigla: 'SC', nome: 'Santa Catarina' },
  { sigla: 'SP', nome: 'São Paulo' }, { sigla: 'SE', nome: 'Sergipe' }, { sigla: 'TO', nome: 'Tocantins' },
];

export const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Sugere a UF pelo texto do concurso/órgão: nome do estado por extenso
 *  ("Amapá" → AP) ou sigla isolada/após barra ("PC/AP", "TJ-SP"). Simples:
 *  devolve '' quando não acha. Nomes mais longos primeiro (Mato Grosso do
 *  Sul antes de Mato Grosso; Rio Grande do Norte antes de "Rio..."). */
export function sugerirUf(...textos: (string | null | undefined)[]): string {
  const juntos = textos.filter(Boolean).join(' ');
  if (!juntos) return '';
  const norm = ` ${normalizarTexto(juntos)} `;
  const porNome = [...UFS].sort((a, b) => b.nome.length - a.nome.length);
  for (const uf of porNome) {
    if (norm.includes(` ${normalizarTexto(uf.nome)} `)) return uf.sigla;
  }
  for (const uf of UFS) {
    // Sigla em maiúscula no texto original, isolada ou após / - (PC/AP, TJ-SP, "AP").
    const re = new RegExp(`(^|[\\s/\\-(])${uf.sigla}(?![A-Za-z])`);
    if (re.test(juntos)) return uf.sigla;
  }
  return '';
}

/** "PC/AP 2025 — Oficial Investigador": pega a 1ª sigla do órgão/concurso
 *  (token em maiúsculas, 2–12 chars, pode ter / ou -) ou o órgão inteiro. */
export function sugerirNomeModelo(orgaoOuConcurso: string, ano: number | null, cargo: string | null | undefined): string {
  const base = orgaoOuConcurso.trim();
  const sigla = base.match(/\b[A-ZÀ-Ý]{2,}(?:[/-][A-ZÀ-Ý]{2,})*\b/)?.[0];
  const curto = sigla && sigla.length <= 12 ? sigla : base.length > 40 ? `${base.slice(0, 40).trim()}…` : base;
  return [curto, ano ? String(ano) : null].filter(Boolean).join(' ') + (cargo ? ` — ${cargo}` : '');
}

/** Mês/ano de uma data ISO (YYYY-MM-DD...). */
export function mesAnoDeData(iso: string | null | undefined): { mes: number | null; ano: number | null } {
  const m = iso?.match(/^(\d{4})-(\d{2})/);
  if (!m) return { mes: null, ano: null };
  return { ano: Number(m[1]), mes: Number(m[2]) };
}

export function rotuloMesAno(mes: number | null, ano: number | null): string {
  if (!ano) return mes ? MESES_ABREV[mes - 1] ?? '' : '';
  return mes ? `${MESES_ABREV[mes - 1]}/${ano}` : String(ano);
}

/** Mais recentes primeiro (ano, mês, criação) e, se `uf` vier, a mesma UF na frente. */
export function ordenarModelos(modelos: ModeloAvaliacao[], uf?: string | null): ModeloAvaliacao[] {
  return [...modelos].sort((a, b) => {
    if (uf) {
      const ua = a.uf === uf ? 0 : 1;
      const ub = b.uf === uf ? 0 : 1;
      if (ua !== ub) return ua - ub;
    }
    const ka = (a.ano ?? 0) * 100 + (a.mes ?? 0);
    const kb = (b.ano ?? 0) * 100 + (b.mes ?? 0);
    if (ka !== kb) return kb - ka;
    return (b.created_at || '').localeCompare(a.created_at || '');
  });
}
