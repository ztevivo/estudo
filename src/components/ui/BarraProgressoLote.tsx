interface BarraProgressoLoteProps {
  /** Rótulo da operação em andamento, ex: "Importando conteúdo programático". */
  titulo: string;
  processados: number;
  total: number;
  /** Rótulo da unidade sendo processada, ex: "itens", "questões". */
  unidade?: string;
  estado?: 'processando' | 'concluido' | 'erro';
  mensagemErro?: string | null;
  /** Total ainda desconhecido: a barra anda sozinha (animação) em vez de mostrar %. */
  indeterminado?: boolean;
  /** Texto livre no lugar de "X de Y itens processados" (ex.: etapa, tempo decorrido). */
  detalhe?: string | null;
}

/** Barra de progresso genérica pra qualquer operação em lote do
 *  sistema (importação, edição em lote, geração de gabarito por IA
 *  etc) — pedido do dono em 14/set/2026: "não criar uma solução
 *  exclusiva apenas para essa tela. Criar ou reutilizar um componente
 *  de progresso que possa ser utilizado nas demais operações em lote
 *  do sistema." */
export function BarraProgressoLote({ titulo, processados, total, unidade = 'itens', estado = 'processando', mensagemErro, indeterminado = false, detalhe }: BarraProgressoLoteProps) {
  const percentual = total > 0 ? Math.min(100, Math.round((processados / total) * 100)) : 0;
  const cor = estado === 'erro' ? 'bg-error' : estado === 'concluido' ? 'bg-secondary' : 'bg-primary';

  return (
    <div className="w-full bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-sm flex items-center gap-2">
          {estado === 'concluido' && <span className="material-symbols-outlined text-secondary text-lg">check_circle</span>}
          {estado === 'erro' && <span className="material-symbols-outlined text-error text-lg">error</span>}
          {estado === 'processando' && <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />}
          {titulo}
        </span>
        {!indeterminado && <span className="text-xs font-bold text-on-surface-variant">{percentual}%</span>}
      </div>
      <div className="w-full bg-surface-container rounded-full h-2.5 overflow-hidden">
        {indeterminado ? (
          <div className={`h-full w-1/3 rounded-full ${cor} animate-[barra-vai-vem_1.4s_ease-in-out_infinite]`} />
        ) : (
          <div className={`h-full rounded-full transition-all duration-300 ${cor}`} style={{ width: `${percentual}%` }} />
        )}
      </div>
      <p className="text-xs text-on-surface-variant">
        {estado === 'erro' && mensagemErro
          ? mensagemErro
          : detalhe
          ? detalhe
          : `${processados} de ${total} ${unidade} processado${total === 1 ? '' : 's'}${estado === 'concluido' ? ' — concluído' : ''}`}
      </p>
    </div>
  );
}
