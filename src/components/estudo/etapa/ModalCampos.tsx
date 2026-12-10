'use client';

import { useState } from 'react';

export type CampoModal = {
  chave: string;
  rotulo: string;
  tipo?: 'text' | 'textarea' | 'date' | 'time' | 'number' | 'select' | 'file';
  opcoes?: { valor: string; rotulo: string }[];
  placeholder?: string;
  metade?: boolean;
};

/** Modal genérico de edição (28/set/2026) — lista de campos simples,
 *  usado para as regras e dados informados de cada etapa. */
export function ModalCampos({ titulo, campos, inicial, onSalvar, onFechar, onExcluir }: {
  titulo: string;
  campos: CampoModal[];
  inicial: Record<string, string>;
  onSalvar: (valores: Record<string, string>, arquivos: Record<string, File | null>) => Promise<void>;
  onFechar: () => void;
  /** Mostra o botão Excluir (edição de um registro existente). */
  onExcluir?: () => void;
}) {
  const [valores, setValores] = useState<Record<string, string>>(inicial);
  const [arquivos, setArquivos] = useState<Record<string, File | null>>({});
  const [salvando, setSalvando] = useState(false);
  const cls = 'w-full bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm text-on-surface focus:ring-2 focus:ring-primary/30 mt-1';

  async function salvar() {
    setSalvando(true);
    try {
      await onSalvar(valores, arquivos);
    } catch (err) {
      console.error('Erro ao salvar:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onFechar}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">{titulo}</h3>
        <div className="grid grid-cols-2 gap-3">
          {campos.map((c) => (
            <label key={c.chave} className={`text-xs text-on-surface-variant ${c.metade ? '' : 'col-span-2'}`}>
              {c.rotulo}
              {c.tipo === 'textarea' ? (
                <textarea value={valores[c.chave] || ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} rows={4} placeholder={c.placeholder} className={`${cls} resize-none`} />
              ) : c.tipo === 'select' ? (
                <select value={valores[c.chave] || ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} className={cls}>
                  <option value="">Não informado</option>
                  {(c.opcoes || []).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                </select>
              ) : c.tipo === 'file' ? (
                <input type="file" accept="application/pdf,.doc,.docx,image/*" onChange={(e) => setArquivos({ ...arquivos, [c.chave]: e.target.files?.[0] || null })} className="block w-full text-xs mt-1" />
              ) : (
                <input type={c.tipo === 'number' ? 'text' : c.tipo || 'text'} inputMode={c.tipo === 'number' ? 'decimal' : undefined} value={valores[c.chave] || ''} onChange={(e) => setValores({ ...valores, [c.chave]: e.target.value })} placeholder={c.placeholder} className={cls} />
              )}
            </label>
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          {onExcluir && (
            <button type="button" onClick={onExcluir} className="px-4 py-2.5 rounded-full text-error hover:bg-error-container/40 text-sm font-bold">Excluir</button>
          )}
          <button type="button" onClick={onFechar} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}
