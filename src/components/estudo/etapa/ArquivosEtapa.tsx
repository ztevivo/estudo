'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getComprovantesFase, criarComprovanteFase, excluirComprovanteFase } from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { formatDate } from '@/lib/utils/format';
import type { ComprovanteFase } from '@/types/estudo';

function tamanho(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Arquivos da etapa (estudo_fase_comprovante) com upload — 28/set/2026. */
export function ArquivosEtapa({ faseId, titulo = 'Documentação Anexa', dica = 'PDF, PNG ou JPG (até 15MB)', className = '', onChange }: {
  faseId: string; titulo?: string; dica?: string; className?: string; onChange?: (arquivos: ComprovanteFase[]) => void;
}) {
  const [arquivos, setArquivos] = useState<ComprovanteFase[]>([]);
  const [enviando, setEnviando] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const a = await getComprovantesFase(faseId);
    setArquivos(a);
    onChange?.(a);
  }, [faseId, onChange]);

  useEffect(() => { carregar(); }, [carregar]);

  async function enviar(arq: File | null | undefined) {
    if (!arq) return;
    if (arq.size > 15 * 1024 * 1024) {
      alert('O arquivo passa de 15 MB. Reduza e tente de novo.');
      return;
    }
    setEnviando(true);
    try {
      const url = await uploadEstudoArquivo(arq, 'comprovantes');
      await criarComprovanteFase({ fase_id: faseId, nome_arquivo: arq.name, tamanho_bytes: arq.size, arquivo_url: url });
      await carregar();
    } catch (err) {
      console.error('Erro ao enviar arquivo:', err);
      alert('Não deu pra enviar agora. Tenta de novo em instantes.');
    } finally {
      setEnviando(false);
      if (ref.current) ref.current.value = '';
    }
  }

  async function remover(a: ComprovanteFase) {
    if (!confirm(`Excluir "${a.nome_arquivo}"?`)) return;
    if (await excluirComprovanteFase(a.id)) await carregar();
  }

  return (
    <div className={`bg-surface-container-lowest rounded-[2rem] p-5 border border-outline-variant/30 space-y-3 ${className}`}>
      <div className="text-xs font-bold text-outline uppercase">{titulo}</div>
      {arquivos.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {arquivos.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 group">
              <a href={a.arquivo_url} target="_blank" rel="noreferrer" className="flex items-center gap-2 min-w-0 text-on-surface hover:text-primary">
                <span className="material-symbols-outlined text-[16px] text-outline shrink-0">{/\.pdf$/i.test(a.nome_arquivo) ? 'picture_as_pdf' : 'description'}</span>
                <span className="truncate">{a.nome_arquivo}</span>
              </a>
              <span className="flex items-center gap-1 shrink-0 text-[11px] text-outline">
                {[tamanho(a.tamanho_bytes), formatDate(a.created_at.slice(0, 10))].filter(Boolean).join(' • ')}
                <button type="button" onClick={() => remover(a)} className="opacity-0 group-hover:opacity-100 hover:text-error" aria-label="Excluir">
                  <span className="material-symbols-outlined text-[14px]">delete</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <label className={`block border-2 border-dashed border-outline-variant/60 rounded-2xl p-3 text-center cursor-pointer hover:border-primary/60 transition-colors ${enviando ? 'opacity-60 pointer-events-none' : ''}`}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); enviar(e.dataTransfer.files?.[0]); }}>
        <span className="material-symbols-outlined text-outline text-xl">cloud_upload</span>
        <p className="text-xs font-bold text-on-surface">{enviando ? 'Enviando...' : 'Arraste ou clique para anexar'}</p>
        <p className="text-[10px] text-outline">{dica}</p>
        <input ref={ref} type="file" accept="application/pdf,image/*,.doc,.docx" className="hidden" onChange={(e) => enviar(e.target.files?.[0])} />
      </label>
    </div>
  );
}
