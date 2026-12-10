
interface DicaEstudoProps {
  texto: string;
  className?: string;
}

export function DicaEstudo({ texto, className = '' }: DicaEstudoProps) {
  return (
    <div className={`bg-secondary-container/30 border border-secondary-container rounded-3xl p-4 flex items-center gap-4 shadow-sm ${className}`}>
      <div className="w-12 h-12 rounded-full bg-white shrink-0 shadow-sm border border-secondary-container/50 flex items-center justify-center text-secondary">
        <span className="material-symbols-outlined text-2xl">tips_and_updates</span>
      </div>
      <div>
        <p className="font-label-sm text-label-sm text-secondary font-bold uppercase mb-1" style={{ letterSpacing: '0.05em' }}>Dica</p>
        <p className="font-body-md text-sm text-on-secondary-container leading-tight">{texto}</p>
      </div>
    </div>
  );
}
