/** Substitui o mascote nas telas do Estudo — pedido de o dono em
 *  28/set/2026 ("evitar colocar mascote nas telas"). Um ícone neutro
 *  num círculo suave, ocupando o mesmo espaço que o mascote ocupava. */
export function IconeEstudo({ icone, tamanho = 28, className = '' }: { icone: string; tamanho?: number; className?: string }) {
  return (
    <div className={`rounded-full bg-primary-container/50 text-primary flex items-center justify-center ${className}`} aria-hidden="true">
      <span className="material-symbols-outlined" style={{ fontSize: tamanho }}>{icone}</span>
    </div>
  );
}
