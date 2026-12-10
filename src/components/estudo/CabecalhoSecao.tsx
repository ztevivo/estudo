import { getGoalColorClasses } from '@/lib/utils/goalColors';

interface CabecalhoSecaoProps {
  icon: string;
  rotulo: string;
  titulo: string;
  colorKey?: string;
}

export function CabecalhoSecao({ icon, rotulo, titulo, colorKey = 'primary-light' }: CabecalhoSecaoProps) {
  const { bg, text } = getGoalColorClasses(colorKey);
  return (
    <div className="flex items-center gap-3 mb-1">
      <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${bg}`}>
        <span className={`material-symbols-outlined text-2xl ${text}`}>{icon}</span>
      </div>
      <div>
        <p className="text-label-sm font-bold text-on-surface-variant" style={{ letterSpacing: '0.04em' }}>{rotulo}</p>
        <h2 className="font-headline font-extrabold text-xl">{titulo}</h2>
      </div>
    </div>
  );
}
