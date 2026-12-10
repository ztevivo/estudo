'use client';

import { useState } from 'react';
import type { ConteudoItemComFilhos, EstatisticaTopico } from '@/types/estudo';

interface DesempenhoNodeProps {
  no: ConteudoItemComFilhos;
  profundidade: number;
  estatisticas: Record<string, EstatisticaTopico>;
}

// Cor por faixa de desempenho — vermelho/rosa pra baixo, amarelo pro médio,
// verde pro bom, seguindo o padrão do Stitch.
function corDaFaixa(percentual: number): { barra: string; texto: string } {
  if (percentual >= 70) return { barra: '#a7c957', texto: 'text-secondary' };
  if (percentual >= 45) return { barra: '#ffe6a7', texto: 'text-[#b8860b]' };
  return { barra: '#ff8fab', texto: 'text-primary' };
}

export function DesempenhoNode({ no, profundidade, estatisticas }: DesempenhoNodeProps) {
  const [colapsado, setColapsado] = useState(profundidade > 1);
  const stat = estatisticas[no.id];
  const total = (stat?.corretas || 0) + (stat?.erradas || 0);
  const percentual = total > 0 ? Math.round(((stat?.corretas || 0) / total) * 100) : null;
  const faixa = percentual !== null ? corDaFaixa(percentual) : null;
  const temFilhos = no.filhos.length > 0;

  return (
    <div className={profundidade === 0 ? 'bg-surface rounded-lg border border-outline-variant/40' : ''}>
      <div className={`flex items-center justify-between gap-3 ${profundidade === 0 ? 'p-3' : 'p-2'} ${percentual === null ? 'opacity-60' : ''}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          {temFilhos ? (
            <button type="button" onClick={() => setColapsado((c) => !c)} className="text-on-surface-variant shrink-0" aria-label={colapsado ? 'Expandir' : 'Recolher'}>
              <span className="material-symbols-outlined text-lg">{colapsado ? 'chevron_right' : 'expand_more'}</span>
            </button>
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-surface-variant shrink-0 ml-1.5" />
          )}
          {profundidade === 0 && (
            <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-primary text-sm">menu_book</span>
            </div>
          )}
          <span className={`truncate ${profundidade === 0 ? 'font-headline font-bold' : profundidade === 1 ? 'font-bold' : 'text-sm text-on-surface-variant'}`}>{no.texto}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0" style={{ minWidth: 130 }}>
          {percentual !== null ? (
            <>
              <div className="flex-1 bg-surface-variant rounded-full overflow-hidden" style={{ height: profundidade === 0 ? 12 : 8 }}>
                <div className="h-full rounded-full transition-all duration-500" style={{ width: `${percentual}%`, backgroundColor: faixa!.barra }} />
              </div>
              <span className={`font-bold w-10 text-right ${profundidade === 0 ? '' : 'text-sm'} ${faixa!.texto}`}>{percentual}%</span>
            </>
          ) : (
            <span className="text-on-surface-variant text-sm ml-auto">--</span>
          )}
        </div>
      </div>

      {!colapsado && temFilhos && (
        <div className={profundidade === 0 ? 'pb-3 pr-3 pl-8 space-y-1.5' : 'pl-6 space-y-1'} style={{ borderLeft: profundidade === 0 ? undefined : '2px dashed #e9ddff', marginLeft: profundidade === 0 ? 0 : 8 }}>
          {percentual === null && profundidade === 0 && (
            <p className="text-on-surface-variant text-sm italic pl-2">Ainda não praticado.</p>
          )}
          {no.filhos.map((filho) => (
            <DesempenhoNode key={filho.id} no={filho} profundidade={profundidade + 1} estatisticas={estatisticas} />
          ))}
        </div>
      )}
    </div>
  );
}
