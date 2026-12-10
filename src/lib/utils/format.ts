export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** Corrigido em 22/set/2026 — bug real reportado pelo dono: uma
 *  data "só dia" tipo "2026-09-22" (sem hora), quando vira
 *  `new Date(...)`, o JavaScript interpreta como meia-noite em UTC.
 *  Ao formatar pro fuso do Brasil (sempre atrás de UTC), isso "puxa"
 *  a data um dia pra trás — 22/09 virava 21/09 na tela, mesmo com o
 *  banco de dados guardando o dia certo. Corrigido: quando a string
 *  é só "AAAA-MM-DD" (sem hora), extrai os números direto, sem
 *  passar pelo fuso horário nenhuma vez. */
export function formatDate(date: string): string {
  const soData = /^\d{4}-\d{2}-\d{2}$/.exec(date);
  if (soData) {
    const [ano, mes, dia] = date.split('-');
    return `${dia}/${mes}/${ano}`;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(date));
}

/** Mesma correção de fuso do formatDate, só que por extenso — "22 de
 *  setembro de 2026". Constrói a data em UTC (meio-dia, pra nunca
 *  cair no dia errado nem em fuso nenhum) só pra pedir o nome do mês
 *  ao Intl, e monta a string na mão — nunca deixa o Intl formatar em
 *  cima do fuso local do navegador. */
export function formatDateExtenso(date: string): string {
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!soData) {
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(date));
  }
  const [, ano, mes, dia] = soData;
  const nomeMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${ano}-${mes}-15T12:00:00Z`));
  return `${parseInt(dia, 10)} de ${nomeMes} de ${ano}`;
}

/** "Hoje" no formato AAAA-MM-DD, mas no FUSO LOCAL do navegador —
 *  nunca use `new Date().toISOString().slice(0, 10)` pra isso: o
 *  toISOString sempre volta em UTC, então entre ~21h e meia-noite no
 *  horário do Brasil (fuso atrás de UTC), ele já mostra o dia de
 *  AMANHÃ. Achado real em 22/set/2026 — usado, por exemplo, pra
 *  decidir se uma fase "já venceu" e deve ser marcada sozinha como
 *  realizada; sem essa correção, isso acontecia 2-3h adiantado
 *  todo fim de tarde/noite. */
export function hojeISOLocal(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/** Quantos dias faltam (ou já passaram, se negativo) de HOJE até uma
 *  data "só dia" — pedido do dono em 22/set/2026, mesma causa
 *  raiz do bug de exibição: subtrair Date.now() de um "new Date"
 *  criado a partir de uma string sem hora também sofria o desvio de
 *  fuso, podendo arredondar pro dia errado. Aqui compara ANO/MÊS/DIA
 *  direto, sem nenhum objeto Date de por meio — sempre em dias de
 *  calendário completos, nunca fração de fuso horário. */
export function diasEntreHojeE(date: string): number {
  const soData = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!soData) return NaN;
  const [, ano, mes, dia] = soData;
  const alvo = Date.UTC(parseInt(ano, 10), parseInt(mes, 10) - 1, parseInt(dia, 10));
  const agora = new Date();
  const hoje = Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.round((alvo - hoje) / 86400000);
}

/** Soma N dias a uma data "só dia" (AAAA-MM-DD) sem passar por fuso —
 *  23/set/2026, pra janelas tipo "próximos 30 dias". */
export function somarDiasISO(date: string, dias: number): string {
  const [ano, mes, dia] = date.split('-').map((n) => parseInt(n, 10));
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

const PASTEL_AVATAR_HEXES = [
  '#eab9ce', // primary-fixed-dim (rosa)
  '#afcccf', // secondary-fixed-dim (menta)
  '#cdc1e1', // tertiary-fixed-dim (lavanda)
  '#7a5365', // primary (vinho)
  '#486366', // secondary (verde-azulado)
  '#635a75', // tertiary (roxo acinzentado)
];

export function randomAvatarColor(): string {
  return PASTEL_AVATAR_HEXES[Math.floor(Math.random() * PASTEL_AVATAR_HEXES.length)];
}

export function formatPercentage(value: number): string {
  return `${Math.round(value)}%`;
}

/** Converts a raw digit string (cents) like "1250" into "R$ 12,50" */
export function centsToDisplay(cents: string): string {
  const num = parseInt(cents || '0', 10);
  return formatCurrency(num / 100);
}

/** Converts a raw digit string (cents) like "1250" into the float 12.5 */
export function centsToFloat(cents: string): number {
  const num = parseInt(cents || '0', 10);
  return num / 100;
}

const AVATAR_COLORS = [
  { bg: 'bg-secondary-container', text: 'text-on-secondary-container' },
  { bg: 'bg-tertiary-container', text: 'text-on-tertiary-container' },
  { bg: 'bg-primary-container', text: 'text-on-primary-container' },
];

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function getAvatarColor(name: string): { bg: string; text: string } {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}
