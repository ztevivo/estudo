/** Selo de dado fictício — regra combinada com o dono em 24/set/2026:
 *  elemento vindo de um modelo do Stitch cuja métrica ainda não existe
 *  no sistema fica na tela com este selo até a lógica ser criada (ver a
 *  lista de pendências). Nunca usar para esconder dado errado. */
export function SeloPrevia({ dica }: { dica?: string }) {
  return (
    <span title={dica || 'Dado fictício do modelo de design — a lógica ainda não foi criada'} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-dashed border-amber-300 bg-amber-50 text-amber-700 text-[10px] font-bold uppercase tracking-wide align-middle shrink-0">
      <span className="material-symbols-outlined text-[12px]">science</span> Prévia
    </span>
  );
}
