import Link from 'next/link';

/** Trilha + botões do topo das páginas de etapa (28/set/2026). */
export function TrilhaEtapa({ concursoId, cargoId, concursoNome, cargoNome, rotuloFase, children }: {
  concursoId: string; cargoId: string; concursoNome?: string | null; cargoNome?: string | null; rotuloFase: string; children?: React.ReactNode;
}) {
  const base = `/estudo/${concursoId}/cargos/${cargoId}`;
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <nav aria-label="Trilha" className="flex items-center flex-wrap gap-2 text-on-surface-variant text-label-sm font-label-sm">
        <Link href="/estudo" className="hover:text-primary transition-colors">Concursos</Link>
        <span className="material-symbols-outlined text-[14px]">chevron_right</span>
        <Link href={`/estudo/${concursoId}`} className="hover:text-primary transition-colors">{concursoNome || 'Concurso'}</Link>
        <span className="material-symbols-outlined text-[14px]">chevron_right</span>
        <Link href={base} className="hover:text-primary transition-colors">{cargoNome || 'Cargo'}</Link>
        <span className="material-symbols-outlined text-[14px]">chevron_right</span>
        <span className="text-primary font-bold bg-primary-fixed/40 px-2.5 py-1 rounded-full">{rotuloFase}</span>
      </nav>
      <div className="flex items-center gap-2 flex-wrap">
        <Link href={base} className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container text-on-surface text-label-sm font-label-sm hover:bg-surface-container-high">
          <span className="material-symbols-outlined text-[16px]">arrow_back</span> Voltar ao Cargo
        </Link>
        {children}
      </div>
    </div>
  );
}
