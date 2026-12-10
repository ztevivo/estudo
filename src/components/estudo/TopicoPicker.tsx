'use client';

import { useState } from 'react';
import { GOAL_COLOR_PALETTE } from '@/lib/utils/goalColors';
import type { ConteudoItemComFilhos } from '@/types/estudo';

interface TopicoPickerNodeProps {
  no: ConteudoItemComFilhos;
  profundidade: number;
  selecionados: Set<string>;
  onToggle: (id: string) => void;
  indiceRaiz?: number;
  contagens?: Record<string, number>;
}

function TopicoPickerNode({ no, profundidade, selecionados, onToggle, indiceRaiz = 0, contagens }: TopicoPickerNodeProps) {
  const [colapsado, setColapsado] = useState(false);
  const contagem = contagens?.[no.id];

  return (
    <div style={{ marginLeft: profundidade > 0 ? 20 : 0 }} className="mt-1">
      <div className="flex items-center gap-1.5">
        {no.filhos.length > 0 ? (
          <button type="button" onClick={() => setColapsado((c) => !c)} className="text-on-surface-variant" aria-label={colapsado ? 'Expandir' : 'Recolher'}>
            <span className="material-symbols-outlined text-lg">{colapsado ? 'chevron_right' : 'expand_more'}</span>
          </button>
        ) : (
          <span className="w-5 inline-block" />
        )}
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={selecionados.has(no.id)}
            onChange={() => onToggle(no.id)}
            className="w-4 h-4 accent-primary"
          />
          {profundidade === 0 && (
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: GOAL_COLOR_PALETTE[indiceRaiz % GOAL_COLOR_PALETTE.length].hex }}
            />
          )}
          <span className={profundidade === 0 ? 'font-bold text-body-md' : 'text-body-md'}>{no.texto}</span>
          {no.fora_do_edital && (
            <span className="text-[10px] font-bold bg-tertiary-container/60 text-on-tertiary-container px-1.5 py-0.5 rounded-full flex items-center gap-0.5" title="Criado pela IA — não estava no edital original cadastrado">
              <span className="material-symbols-outlined" style={{ fontSize: 11 }}>warning</span> Fora do Edital
            </span>
          )}
          {!!contagem && (
            <span className="text-xs bg-surface-container-high px-2 py-0.5 rounded-full text-on-surface-variant">{contagem}q</span>
          )}
        </label>
      </div>

      {!colapsado && no.filhos.length > 0 && (
        <div>
          {no.filhos.map((filho) => (
            <TopicoPickerNode key={filho.id} no={filho} profundidade={profundidade + 1} selecionados={selecionados} onToggle={onToggle} indiceRaiz={indiceRaiz} contagens={contagens} />
          ))}
        </div>
      )}
    </div>
  );
}

interface TopicoPickerProps {
  arvore: ConteudoItemComFilhos[];
  selecionados: string[];
  onChange: (ids: string[]) => void;
  contagens?: Record<string, number>;
}

export function TopicoPicker({ arvore, selecionados, onChange, contagens }: TopicoPickerProps) {
  const setSelecionados = new Set(selecionados);

  function toggle(id: string) {
    const novo = new Set(setSelecionados);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    onChange(Array.from(novo));
  }

  if (arvore.length === 0) {
    return (
      <p className="text-on-surface-variant text-sm">
        Esse cargo ainda não tem conteúdo programático cadastrado — cadastre primeiro pra poder vincular tópicos às questões.
      </p>
    );
  }

  return (
    <div className="max-h-64 overflow-y-auto pr-2">
      {arvore.map((no, i) => (
        <TopicoPickerNode key={no.id} no={no} profundidade={0} selecionados={setSelecionados} onToggle={toggle} indiceRaiz={i} contagens={contagens} />
      ))}
    </div>
  );
}
