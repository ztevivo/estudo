'use client';

import { usePathname } from 'next/navigation';
import { Header, AccentBanner } from '@/components/layout';

// Mesmas páginas do menu de atalhos do módulo (ESTUDO_ITEMS no Header) —
// só nessas mostra a logo; o resto (uma página de detalhe dentro de
// Concursos, por exemplo) mostra "voltar".
const PAGINAS_DE_TOPO = ['/estudo', '/estudo/questoes', '/estudo/desempenho', '/estudo/recorrencia', '/estudo/acervo-compartilhado', '/estudo/grupos', '/estudo/compartilhado', '/estudo/catalogo', '/estudo/importar-prova', '/estudo/modelos-avaliacao'];

export default function EstudoLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const mostrarVoltar = !PAGINAS_DE_TOPO.includes(pathname || '');

  return (
    <>
      <Header showBack={mostrarVoltar} />
      {/* Teste pedido em 18/set/2026: mesma faixa com
       *  gradiente que já existia só na Família, agora testando no
       *  Estudo também — aparece em toda página do módulo, como lá. */}
      <AccentBanner>
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary">school</span>
          <span className="font-headline font-extrabold text-lg text-on-surface">Estudo</span>
        </div>
      </AccentBanner>
      <main className="flex-1 px-container-padding pb-24 max-w-6xl mx-auto w-full">
        {children}
      </main>
    </>
  );
}
