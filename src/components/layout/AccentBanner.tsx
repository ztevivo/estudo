'use client';

import { COR_DESTAQUE } from './Header';

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface Props {
  children: React.ReactNode;
  className?: string;
}

/** Faixa com gradiente na cor de destaque do sistema. */
export function AccentBanner({ children, className = '' }: Props) {
  const gradient = `linear-gradient(180deg, ${hexToRgba(COR_DESTAQUE.fundo, 0.4)} 0%, #fbf9f7 100%)`;

  return (
    <div className={`px-container-padding pt-4 pb-4 ${className}`} style={{ background: gradient }}>
      <div className="max-w-6xl mx-auto w-full">{children}</div>
    </div>
  );
}
