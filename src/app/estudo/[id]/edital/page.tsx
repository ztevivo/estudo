'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Toast } from '@/components/ui';
import { getConcursoById, getEditalVersoes, createEditalVersao, deleteEditalVersao } from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import type { Concurso, EditalVersao } from '@/types/estudo';

export default function EditalConcursoPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [versoes, setVersoes] = useState<EditalVersao[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalAberto, setModalAberto] = useState(false);
  const [descricaoMudanca, setDescricaoMudanca] = useState('');
  const [dataPublicacao, setDataPublicacao] = useState('');
  const [arquivoVersao, setArquivoVersao] = useState<File | null>(null);
  const [enviandoVersao, setEnviandoVersao] = useState(false);
  const [toast, setToast] = useState<{ message: string; subtitle?: string; type: 'success' | 'error' } | null>(null);

  const carregar = useCallback(async () => {
    const [c, v] = await Promise.all([getConcursoById(params.id), getEditalVersoes(params.id)]);
    setConcurso(c);
    setVersoes(v.slice().sort((a, b) => b.numero_versao - a.numero_versao));
    setLoading(false);
  }, [params.id]);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleAdicionarVersao() {
    setEnviandoVersao(true);
    try {
      let anexo_url: string | null = null;
      if (arquivoVersao) anexo_url = await uploadEstudoArquivo(arquivoVersao, 'editais');
      const proximoNumero = versoes.length > 0 ? Math.max(...versoes.map((v) => v.numero_versao)) + 1 : 1;
      await createEditalVersao({
        concurso_id: params.id,
        numero_versao: proximoNumero,
        data_publicacao: dataPublicacao || null,
        descricao_mudanca: descricaoMudanca.trim() || null,
        anexo_url,
      });
      setModalAberto(false);
      setDescricaoMudanca('');
      setDataPublicacao('');
      setArquivoVersao(null);
      await carregar();
    } catch (err) {
      console.error('Erro ao registrar retificação:', err);
      setToast({ message: 'Ops!', subtitle: 'Não deu pra registrar a retificação agora.', type: 'error' });
    } finally {
      setEnviandoVersao(false);
    }
  }

  async function handleExcluirVersao(v: EditalVersao) {
    if (!confirm(`Excluir a versão ${v.numero_versao} do edital?`)) return;
    try {
      await deleteEditalVersao(v.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir versão:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!concurso) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Concurso não encontrado</p>
        <Button variant="primary" onClick={() => router.push('/estudo')}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-16">
      <Link href={`/estudo/${concurso.id}`} className="text-primary text-sm font-bold flex items-center gap-1 mb-4">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao concurso
      </Link>

      <section className="relative bg-surface-container-lowest rounded-3xl p-6 md:p-8 estudo-shadow overflow-hidden flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6 mb-8">
        <div className="absolute -top-16 -right-16 w-48 h-48 bg-secondary-container/30 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-secondary-container flex items-center justify-center text-on-secondary-container shrink-0">
            <span className="material-symbols-outlined text-3xl">history_edu</span>
          </div>
          <div>
            <h1 className="font-headline font-extrabold text-2xl">Retificações do Edital</h1>
            <p className="text-on-surface-variant mt-1">{concurso.nome}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setModalAberto(true)}
          className="relative z-10 w-full sm:w-auto px-5 py-2.5 rounded-full text-sm bg-primary text-on-primary font-bold shadow-md shadow-primary/20 hover:opacity-90 transition-all flex items-center justify-center gap-2"
        >
          <span className="material-symbols-outlined text-lg">add</span> Registrar Nova Retificação
        </button>
      </section>

      {/* Linha do tempo */}
      <div className="relative pl-4">
        <div className="absolute left-[27px] top-2 bottom-2 w-0.5 bg-surface-variant" />
        <div className="space-y-6">
          {versoes.map((v) => (
            <div key={v.id} className="relative pl-10">
              <div className="absolute left-0 top-0 w-9 h-9 rounded-full bg-secondary-container border-4 border-background flex items-center justify-center text-on-secondary-container font-bold text-xs shrink-0 z-10">
                V{v.numero_versao}
              </div>
              <div className="bg-surface-container-lowest rounded-2xl p-5 estudo-shadow flex flex-col sm:flex-row justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h3 className="font-bold">Versão {v.numero_versao}</h3>
                    {v.data_publicacao && <span className="text-label-sm text-on-surface-variant">· {v.data_publicacao}</span>}
                  </div>
                  {v.descricao_mudanca && <p className="text-on-surface-variant">{v.descricao_mudanca}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {v.anexo_url && (
                    <a
                      href={v.anexo_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded-full bg-secondary-container/40 text-on-secondary-container text-sm font-bold hover:bg-secondary-container/70 transition-colors flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-base">description</span> Ver PDF
                    </a>
                  )}
                  <button type="button" onClick={() => handleExcluirVersao(v)} className="p-2 rounded-full text-outline hover:text-error hover:bg-error-container/50 transition-colors" aria-label="Excluir">
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Edital original — sempre no fim, com os dados reais do concurso */}
          <div className="relative pl-10">
            <div className="absolute left-0 top-0 w-9 h-9 rounded-full bg-surface-container-high border-4 border-background flex items-center justify-center text-on-surface-variant shrink-0 z-10">
              <span className="material-symbols-outlined text-lg">flag</span>
            </div>
            <div className="border-2 border-dashed border-outline-variant/60 rounded-2xl p-5 flex flex-col sm:flex-row justify-between gap-4 opacity-80">
              <div>
                <h3 className="font-bold">Edital Original</h3>
                <p className="text-on-surface-variant text-sm">
                  {concurso.data_publicacao_edital ? `Publicado em ${concurso.data_publicacao_edital}` : 'Data de publicação não informada'}
                </p>
              </div>
              {concurso.link_oficial && (
                <a href={concurso.link_oficial} target="_blank" rel="noreferrer" className="px-4 py-2 rounded-full bg-surface-container text-on-surface-variant text-sm font-bold hover:bg-surface-variant transition-colors flex items-center gap-1 shrink-0 self-start">
                  <span className="material-symbols-outlined text-base">open_in_new</span> Ver Edital
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal de nova retificação */}
      {modalAberto && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setModalAberto(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 w-full max-w-md estudo-shadow" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-headline font-bold text-lg mb-4">Registrar Retificação</h3>
            <div className="space-y-3">
              <textarea
                value={descricaoMudanca}
                onChange={(e) => setDescricaoMudanca(e.target.value)}
                placeholder="O que mudou nessa retificação?"
                rows={3}
                className="w-full px-4 py-3 rounded-lg bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
              />
              <input
                type="date"
                value={dataPublicacao}
                onChange={(e) => setDataPublicacao(e.target.value)}
                className="w-full px-4 py-3 rounded-lg bg-surface-container-low focus:outline-none focus:ring-2 focus:ring-secondary"
              />
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setArquivoVersao(e.target.files?.[0] || null)}
                className="w-full text-sm"
              />
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button type="button" onClick={() => setModalAberto(false)} className="px-5 py-2.5 rounded-full text-on-surface-variant font-bold hover:bg-surface-variant transition-colors">
                Cancelar
              </button>
              <Button onClick={handleAdicionarVersao} isLoading={enviandoVersao} size="sm">Salvar</Button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <Toast message={toast.message} subtitle={toast.subtitle} type={toast.type} onClose={() => setToast(null)} />
      )}
    </div>
  );
}
