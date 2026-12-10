'use client';

import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { NotificationBell } from './NotificationBell';

interface HeaderProps {
  /** Mantido por compatibilidade — não é exibido. */
  title?: string;
  showBack?: boolean;
  rightAction?: React.ReactNode;
}

/** Cor de destaque do sistema (usada também pela AccentBanner). */
export const COR_DESTAQUE = { fundo: '#f4e6ec', texto: '#5a3a4a' };

/** Atalhos do Estudo (barra abaixo do cabeçalho). */
const ATALHOS = [
  { icon: 'home', href: '/estudo', label: 'Início' },
  { icon: 'quiz', href: '/estudo/questoes', label: 'Praticar' },
  { icon: 'analytics', href: '/estudo/desempenho', label: 'Desempenho' },
  { icon: 'library_books', href: '/estudo/catalogo', label: 'Catálogo' },
  { icon: 'upload_file', href: '/estudo/importar-prova', label: 'Importar prova' },
  { icon: 'gavel', href: '/estudo/modelos-avaliacao', label: 'Regras por banca' },
  { icon: 'groups', href: '/estudo/grupos', label: 'Grupos e duelos' },
  { icon: 'inbox', href: '/estudo/compartilhado', label: 'Compartilhado comigo' },
];

export function Header({ showBack, rightAction }: HeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const naConfiguracao = pathname?.startsWith('/settings');

  const ativo = (href: string) => (href === '/estudo' ? pathname === href : pathname?.startsWith(href));

  return (
    <>
    <header className="flex justify-between items-center w-full px-container-padding py-4 bg-surface gap-3">
      <div className="flex items-center gap-2 shrink-0">
        {showBack ? (
          <Button
            variant="ghost"
            size="sm"
            icon="arrow_back"
            onClick={() => router.back()}
            className="!p-3 !rounded-full bg-surface-container-lowest shadow-sm"
          />
        ) : (
          <Link href="/estudo" className="flex items-center gap-2 group">
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
              style={{ background: COR_DESTAQUE.fundo, color: COR_DESTAQUE.texto }}
            >
              <span className="material-symbols-outlined">school</span>
            </span>
            <span className="font-headline-md text-headline-md tracking-tight hidden sm:inline" style={{ color: COR_DESTAQUE.texto }}>
              Estudo
            </span>
          </Link>
        )}
      </div>

      <div className="flex items-center gap-1">
        {rightAction}
        <NotificationBell />
        <Link
          href="/settings"
          title="Configurações"
          aria-label="Configurações"
          className={`flex items-center w-10 h-10 justify-center rounded-full transition-colors ${
            naConfiguracao ? 'bg-primary-fixed text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined">settings</span>
        </Link>
      </div>
    </header>
    {pathname?.startsWith('/estudo') && (
      <nav className="w-full px-container-padding pb-2 overflow-x-auto" aria-label="Atalhos do Estudo">
        <div className="flex gap-2 w-max">
          {ATALHOS.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${ativo(a.href) ? '' : 'text-on-surface-variant hover:bg-surface-container'}`}
              style={ativo(a.href) ? { background: COR_DESTAQUE.fundo, color: COR_DESTAQUE.texto } : undefined}
            >
              <span className="material-symbols-outlined text-[18px]">{a.icon}</span>
              {a.label}
            </Link>
          ))}
        </div>
      </nav>
    )}
    </>
  );
}
