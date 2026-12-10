'use client';

import type { ModeloAvaliacao } from '@/types/estudo';
import { rotuloMesAno } from '@/lib/estudo/modelosBanca';

/** Modal só-leitura com o Markdown de um modelo de avaliação da banca. */
export function ModeloMarkdownModal({ modelo, onFechar }: { modelo: ModeloAvaliacao; onFechar: () => void }) {
  const meta = [modelo.banca, modelo.uf, rotuloMesAno(modelo.mes, modelo.ano), modelo.orgao, modelo.certame, modelo.cargo_referencia].filter(Boolean).join(' · ');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={onFechar}>
      <div className="bg-surface-container-lowest w-full max-w-2xl max-h-[85vh] rounded-2xl shadow-xl border border-outline-variant/30 p-6 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-headline font-bold text-on-surface">{modelo.nome}</h3>
            <p className="text-xs text-on-surface-variant">{meta}</p>
            {modelo.resumo && <p className="text-xs text-on-surface mt-1">{modelo.resumo}</p>}
          </div>
          <button type="button" onClick={onFechar} className="text-on-surface-variant hover:text-on-surface" aria-label="Fechar">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <pre className="text-xs bg-surface-container-low p-4 rounded-xl overflow-auto whitespace-pre-wrap font-mono flex-1">{modelo.markdown}</pre>
      </div>
    </div>
  );
}
