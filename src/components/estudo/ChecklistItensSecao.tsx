'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  getChecklistItems, createChecklistItem, updateChecklistItem, deleteChecklistItem,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import type { ChecklistItem, StatusChecklistItem } from '@/types/estudo';

const STATUS_INFO: Record<StatusChecklistItem, { label: string; cor: string; icon: string }> = {
  pendente: { label: 'Pendente', cor: 'bg-surface-container text-on-surface-variant', icon: 'schedule' },
  concluido: { label: 'Concluído', cor: 'bg-secondary-container text-on-secondary-container', icon: 'check_circle' },
  expirado: { label: 'Expirado', cor: 'bg-error-container text-on-error-container', icon: 'warning' },
  nao_aplica: { label: 'Não se Aplica', cor: 'bg-surface-container-highest text-outline', icon: 'block' },
};

interface Props {
  faseId: string;
  /** Categorias sugeridas no cadastro — o usuário pode digitar outra. */
  categoriasSugeridas?: string[];
  /** Como chamar cada item nos textos da tela (ex: "Exame", "Certidão", "Documento"). */
  rotuloItem?: string;
  /** Mostra o campo de validade — útil pra exames/certidões, não pra dossiê de posse. */
  exigeValidade?: boolean;
}

/** Checklist de itens — pedido em 17/set/2026. Estrutura
 *  compartilhada entre Exames Médicos, Investigação Social e
 *  Nomeação/Posse: mesmo formato por baixo (item, categoria
 *  opcional, status, anexo próprio), só o rótulo e os campos extras
 *  mudam por tela. */
export function ChecklistItensSecao({ faseId, categoriasSugeridas = [], rotuloItem = 'Item', exigeValidade = false }: Props) {
  const [itens, setItens] = useState<ChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalAberto, setModalAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [enviandoAnexoId, setEnviandoAnexoId] = useState<string | null>(null);

  // Campos do modal de novo item
  const [novoNome, setNovoNome] = useState('');
  const [novaCategoria, setNovaCategoria] = useState(categoriasSugeridas[0] || '');
  const [novaValidade, setNovaValidade] = useState('');

  const carregar = useCallback(async () => {
    setItens(await getChecklistItems(faseId));
    setLoading(false);
  }, [faseId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function handleAdicionar() {
    if (!novoNome.trim()) return;
    setSalvando(true);
    try {
      await createChecklistItem({
        fase_id: faseId,
        nome: novoNome.trim(),
        categoria: novaCategoria.trim() || null,
        data_validade: exigeValidade && novaValidade ? novaValidade : null,
      });
      setNovoNome('');
      setNovaValidade('');
      setModalAberto(false);
      await carregar();
    } catch (err) {
      console.error('Erro ao adicionar item do checklist:', err);
      alert('Não deu pra adicionar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function handleMudarStatus(item: ChecklistItem, novoStatus: StatusChecklistItem) {
    try {
      await updateChecklistItem(item.id, { status: novoStatus });
      await carregar();
    } catch (err) {
      console.error('Erro ao atualizar status do item:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  async function handleExcluir(item: ChecklistItem) {
    if (!confirm(`Excluir "${item.nome}" do checklist?`)) return;
    try {
      await deleteChecklistItem(item.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir item do checklist:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  async function handleUploadAnexo(item: ChecklistItem, file: File) {
    setEnviandoAnexoId(item.id);
    try {
      const url = await uploadEstudoArquivo(file, 'checklist');
      await updateChecklistItem(item.id, { arquivo_url: url, status: item.status === 'pendente' ? 'concluido' : item.status });
      await carregar();
    } catch (err) {
      console.error('Erro ao enviar anexo do item:', err);
      alert('Não deu pra enviar o arquivo agora. Tenta de novo em instantes.');
    } finally {
      setEnviandoAnexoId(null);
    }
  }

  if (loading) {
    return <div className="h-32 bg-surface-container-high rounded-xl animate-pulse" />;
  }

  // Agrupa por categoria, mantendo os sem categoria num grupo "Outros".
  const grupos = new Map<string, ChecklistItem[]>();
  for (const item of itens) {
    const chave = item.categoria || 'Outros';
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(item);
  }
  const concluidos = itens.filter((i) => i.status === 'concluido').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <h2 className="font-bold text-sm text-on-surface">Checklist</h2>
          {itens.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold">
              {concluidos}/{itens.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold hover:opacity-90 transition-all"
        >
          <span className="material-symbols-outlined text-sm">add</span> Adicionar {rotuloItem}
        </button>
      </div>

      {itens.length === 0 ? (
        <div className="bg-surface-container-low rounded-2xl p-6 border border-dashed border-outline-variant/50 text-center">
          <p className="text-on-surface-variant text-sm">Nenhum {rotuloItem.toLowerCase()} cadastrado ainda.</p>
        </div>
      ) : (
        Array.from(grupos.entries()).map(([categoria, itensDoGrupo]) => (
          <div key={categoria} className="space-y-2">
            {grupos.size > 1 && <p className="text-xs font-bold text-outline uppercase tracking-wide">{categoria}</p>}
            {itensDoGrupo.map((item) => {
              const info = STATUS_INFO[item.status];
              const vencido = item.data_validade && item.data_validade < hojeISOLocal() && item.status !== 'concluido';
              return (
                <div key={item.id} className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${vencido ? 'bg-error-container/15 border-error/20' : 'bg-surface-container-low border-outline-variant/15'}`}>
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className={`material-symbols-outlined text-lg mt-0.5 shrink-0 ${vencido ? 'text-error' : item.status === 'concluido' ? 'text-secondary' : 'text-outline'}`}>
                      {vencido ? 'warning' : info.icon}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-on-surface truncate">{item.nome}</p>
                      {item.data_validade && (
                        <p className={`text-xs ${vencido ? 'text-error font-bold' : 'text-on-surface-variant'}`}>
                          Validade: {formatDate(item.data_validade)}{vencido ? ' (vencida)' : ''}
                        </p>
                      )}
                      {item.arquivo_url && (
                        <a href={item.arquivo_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-0.5">
                          <span className="material-symbols-outlined text-xs">picture_as_pdf</span> Ver anexo
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${vencido ? 'bg-error text-on-error' : info.cor}`}>{vencido ? 'Vencido' : info.label}</span>
                    <label className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-all ${enviandoAnexoId === item.id ? 'opacity-50' : 'bg-surface-container-lowest hover:bg-surface-container border border-outline-variant/30'}`} title="Anexar PDF">
                      <span className="material-symbols-outlined text-sm text-primary">upload_file</span>
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        className="hidden"
                        disabled={enviandoAnexoId === item.id}
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadAnexo(item, f); e.target.value = ''; }}
                      />
                    </label>
                    <select
                      value={item.status}
                      onChange={(e) => handleMudarStatus(item, e.target.value as StatusChecklistItem)}
                      className="text-xs bg-surface-container-lowest border border-outline-variant/30 rounded-full px-2 py-1"
                      title="Mudar status"
                    >
                      {Object.entries(STATUS_INFO).map(([valor, i]) => (
                        <option key={valor} value={valor}>{i.label}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => handleExcluir(item)} className="w-7 h-7 rounded-full flex items-center justify-center text-outline hover:text-error hover:bg-error-container/30 transition-all" title="Excluir">
                      <span className="material-symbols-outlined text-sm">delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ))
      )}

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalAberto(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Adicionar {rotuloItem}</h3>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Nome *</label>
              <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder={`Nome d${rotuloItem.toLowerCase().startsWith('a') ? 'a' : 'o'} ${rotuloItem.toLowerCase()}`} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" autoFocus />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Categoria (opcional)</label>
              {categoriasSugeridas.length > 0 ? (
                <select value={novaCategoria} onChange={(e) => setNovaCategoria(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm">
                  <option value="">Sem categoria</option>
                  {categoriasSugeridas.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              ) : (
                <input value={novaCategoria} onChange={(e) => setNovaCategoria(e.target.value)} placeholder="Ex: Documentos Pessoais" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
              )}
            </div>
            {exigeValidade && (
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Validade (opcional)</label>
                <input type="date" value={novaValidade} onChange={(e) => setNovaValidade(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalAberto(false)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={handleAdicionar} disabled={!novoNome.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Adicionar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
