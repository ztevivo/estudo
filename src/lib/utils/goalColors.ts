export interface GoalColorOption {
  key: string;
  label: string;
  /** Background for icon circles / preview */
  bg: string;
  /** Foreground for icon / accents */
  text: string;
  /** Solid fill used in progress bars */
  bar: string;
  /** Hex equivalent of `bg`, for SVG fills where Tailwind classes don't apply */
  hex: string;
}

export const GOAL_COLOR_PALETTE: GoalColorOption[] = [
  { key: 'primary', label: 'Rosa', bg: 'bg-primary-container', text: 'text-primary', bar: 'bg-primary', hex: '#ffcce1' },
  { key: 'secondary', label: 'Menta', bg: 'bg-secondary-container', text: 'text-secondary', bar: 'bg-secondary', hex: '#cbe8eb' },
  { key: 'tertiary', label: 'Lavanda', bg: 'bg-tertiary-container', text: 'text-tertiary', bar: 'bg-tertiary', hex: '#e1d5f5' },
  { key: 'primary-light', label: 'Rosa Claro', bg: 'bg-primary-fixed', text: 'text-on-primary-fixed-variant', bar: 'bg-primary-fixed-dim', hex: '#ffd8e7' },
  { key: 'secondary-light', label: 'Menta Clara', bg: 'bg-secondary-fixed', text: 'text-on-secondary-fixed-variant', bar: 'bg-secondary-fixed-dim', hex: '#cbe8eb' },
  { key: 'tertiary-light', label: 'Lavanda Clara', bg: 'bg-tertiary-fixed', text: 'text-on-tertiary-fixed-variant', bar: 'bg-tertiary-fixed-dim', hex: '#e9ddfd' },
  { key: 'primary-deep', label: 'Rosa Forte', bg: 'bg-primary-fixed-dim', text: 'text-on-primary-fixed-variant', bar: 'bg-primary', hex: '#eab9ce' },
  { key: 'secondary-deep', label: 'Menta Forte', bg: 'bg-secondary-fixed-dim', text: 'text-on-secondary-fixed-variant', bar: 'bg-secondary', hex: '#afcccf' },
  { key: 'tertiary-deep', label: 'Lavanda Forte', bg: 'bg-tertiary-fixed-dim', text: 'text-on-tertiary-fixed-variant', bar: 'bg-tertiary', hex: '#cdc1e1' },
];

export function getGoalColorClasses(key: string | null | undefined): GoalColorOption {
  return GOAL_COLOR_PALETTE.find((c) => c.key === key) || GOAL_COLOR_PALETTE[0];
}

/**
 * Gera os caminhos SVG (path "d") de N fatias iguais de um círculo
 * centrado em (50,50) com raio 45 (viewBox "0 0 100 100").
 * Para n <= 1, retorna um array vazio — nesse caso, desenhe um <circle> cheio.
 */
export function getPieSlicePaths(n: number): string[] {
  if (n <= 1) return [];

  const slices: string[] = [];
  const radius = 45;
  const cx = 50;
  const cy = 50;

  for (let i = 0; i < n; i++) {
    const startAngle = -90 + i * (360 / n);
    const endAngle = -90 + (i + 1) * (360 / n);
    const startRad = (startAngle * Math.PI) / 180;
    const endRad = (endAngle * Math.PI) / 180;

    const x1 = cx + radius * Math.cos(startRad);
    const y1 = cy + radius * Math.sin(startRad);
    const x2 = cx + radius * Math.cos(endRad);
    const y2 = cy + radius * Math.sin(endRad);
    const largeArc = 360 / n > 180 ? 1 : 0;

    slices.push(`M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`);
  }

  return slices;
}
