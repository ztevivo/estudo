import Link from 'next/link';

export interface TrilhaItem {
  label: string;
  href?: string;
}

/** dez06: toda trilha começa no Início do Estudo, para sempre ter o caminho de volta. */
export function TrilhaEstudo({ itens }: { itens: TrilhaItem[] }) {
  return (
    <nav aria-label="Trilha de navegação" className="flex items-center gap-1 text-sm text-on-surface-variant flex-wrap">
      <Link href="/estudo" className="hover:text-primary font-bold flex items-center gap-1 shrink-0" title="Início do Estudo">
        <span className="material-symbols-outlined text-base">home</span>
        <span className="hidden sm:inline">Estudo</span>
      </Link>
      {itens.map((item, i) => (
        <span key={i} className="flex items-center gap-1 min-w-0">
          <span className="material-symbols-outlined text-base shrink-0">chevron_right</span>
          {item.href ? (
            <Link href={item.href} className="hover:text-primary font-bold truncate max-w-[160px]">{item.label}</Link>
          ) : (
            <span className="font-bold text-on-surface truncate max-w-[160px]">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
