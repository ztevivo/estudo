type VarianteBadge = 'neutro' | 'sucesso' | 'atencao' | 'perigo' | 'destaque' | 'info';

const PALETA: Record<VarianteBadge, string> = {
  // Cinza suave — estados neutros (Inativa, Avulsa sem destaque)
  neutro: 'bg-surface-container text-on-surface-variant',
  // Verde-água pastel — estados positivos (Vigente, Ativa)
  sucesso: 'bg-secondary-container/60 text-on-secondary-container',
  // Âmbar pastel — atenção sem ser agressivo (Anulada, Possível duplicada)
  atencao: 'bg-[#fef3d9] text-[#8a5a12]',
  // Rosa mais concentrado, ainda pastel — só pra casos que precisam
  // chamar mais atenção (Duplicada confirmada), nunca vermelho puro
  perigo: 'bg-[#ffd9d0] text-[#8a3a24]',
  // Rosa da marca — vínculo/origem (Vinculada, tópico)
  destaque: 'bg-primary-container/60 text-on-primary-container',
  // Lilás pastel — informativo (Recorrente, contagem)
  info: 'bg-tertiary-container/50 text-on-tertiary-container',
};

/** Badge padronizado do módulo Estudo — pedido em
 *  14/set/2026: "adotar esse padrão de maneira mais consistente...
 *  evitar cores muito fortes ou pesadas... preferir tons pastéis".
 *  Reaproveitar em qualquer lugar do módulo que hoje monta uma
 *  classe de badge na mão, em vez de inventar uma cor nova cada vez. */
export function BadgeEstudo({ variante = 'neutro', children, icon }: { variante?: VarianteBadge; children: React.ReactNode; icon?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${PALETA[variante]}`}>
      {icon && <span className="material-symbols-outlined" style={{ fontSize: 13 }}>{icon}</span>}
      {children}
    </span>
  );
}
