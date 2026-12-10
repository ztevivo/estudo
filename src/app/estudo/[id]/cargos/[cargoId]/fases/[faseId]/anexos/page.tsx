'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import { getFaseById, getCargoById, getConcursoById, getFaseAnexos, createFaseAnexo, deleteFaseAnexo } from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import type { Cargo, Concurso, Fase, FaseAnexo, TipoAnexoFase } from '@/types/estudo';

const ANEXO_OPTIONS: { value: TipoAnexoFase; label: string; icon: string; iconeBg: string; iconeCor: string }[] = [
  { value: 'prova', label: 'Prova', icon: 'description', iconeBg: 'bg-primary-container/30', iconeCor: 'text-primary' },
  { value: 'gabarito_preliminar', label: 'Gabarito Preliminar', icon: 'fact_check', iconeBg: 'bg-secondary-container/30', iconeCor: 'text-secondary' },
  { value: 'gabarito_definitivo', label: 'Gabarito Definitivo', icon: 'verified', iconeBg: 'bg-surface-container-high', iconeCor: 'text-primary' },
];

export default function AnexosFasePage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [anexos, setAnexos] = useState<FaseAnexo[]>([]);
  const [loading, setLoading] = useState(true);

  const [tipoAnexoNovo, setTipoAnexoNovo] = useState<TipoAnexoFase>('prova');
  const [enviandoAnexo, setEnviandoAnexo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    const [f, a, cg] = await Promise.all([getFaseById(params.faseId), getFaseAnexos(params.faseId), getCargoById(params.cargoId)]);
    setFase(f);
    setAnexos(a);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    setLoading(false);
  }, [params.faseId, params.cargoId]);

  useEffect(() => { carregar(); }, [carregar]);

  async function handleArquivoEscolhido(arquivo: File | null | undefined) {
    if (!arquivo) return;
    setEnviandoAnexo(true);
    try {
      const pasta = tipoAnexoNovo === 'prova' ? 'provas' : 'gabaritos';
      const url = await uploadEstudoArquivo(arquivo, pasta);
      await createFaseAnexo(params.faseId, tipoAnexoNovo, url);
      await carregar();
    } catch (err) {
      console.error('Erro ao enviar anexo:', err);
      alert('Não deu pra enviar o arquivo agora. Tenta de novo em instantes.');
    } finally {
      setEnviandoAnexo(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleExcluirAnexo(a: FaseAnexo) {
    if (!confirm('Excluir esse anexo?')) return;
    try {
      await deleteFaseAnexo(a.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir anexo:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!fase) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Fase não encontrada</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}`)}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-8 space-y-8">
      <div className="space-y-2">
        <TrilhaEstudo
          itens={[
            { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
            { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
            { label: fase?.tipo_fase.replace(/_/g, ' ') || 'Fase', href: `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}` },
            { label: 'Anexos' },
          ]}
        />
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}`} className="text-primary text-sm font-bold flex items-center gap-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar à fase
        </Link>
      </div>

      <div className="flex items-center gap-6 p-6 rounded-2xl bg-surface-container-low shadow-sm border border-surface-variant">
        <div className="w-20 h-20 shrink-0">
          <IconeEstudo icone="attach_file" tamanho={36} className="w-full h-full" />
        </div>
        <div>
          <h2 className="font-headline font-bold text-lg mb-1">Pastinha de Documentos</h2>
          <p className="text-on-surface-variant text-sm">Aqui estão os PDFs importantes dessa fase — tudo organizadinho pra você.</p>
        </div>
      </div>

      <section>
        <h3 className="font-headline font-bold text-lg text-primary mb-4">Arquivos Disponíveis</h3>
        {anexos.length === 0 ? (
          <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
            <span className="material-symbols-outlined text-3xl text-outline">attach_file</span>
            <p className="text-on-surface-variant text-sm">Nenhum anexo enviado ainda.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {anexos.map((a) => {
              const opt = ANEXO_OPTIONS.find((o) => o.value === a.tipo_anexo)!;
              return (
                <div key={a.id} className="group bg-surface-container-lowest rounded-xl estudo-shadow p-5 flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-full ${opt.iconeBg} flex items-center justify-center shrink-0 ${opt.iconeCor}`}>
                    <span className="material-symbols-outlined text-2xl">{opt.icon}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold group-hover:text-primary transition-colors truncate">{opt.label}</h4>
                    <p className="text-on-surface-variant text-sm mt-0.5">PDF</p>
                  </div>
                  <a href={a.arquivo_url} target="_blank" rel="noreferrer" className="text-outline hover:text-primary transition-colors p-2 rounded-full hover:bg-surface-variant/50 shrink-0" aria-label="Abrir">
                    <span className="material-symbols-outlined">open_in_new</span>
                  </a>
                  <button type="button" onClick={() => handleExcluirAnexo(a)} className="text-outline hover:text-error transition-colors p-2 rounded-full hover:bg-error-container/50 shrink-0" aria-label="Excluir">
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h3 className="font-headline font-bold text-lg text-primary mb-4">Adicionar Novo Documento</h3>
        <div className="flex flex-wrap gap-2 mb-4">
          {ANEXO_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTipoAnexoNovo(opt.value)}
              className={`px-4 py-2 rounded-full font-bold transition-all text-sm ${
                tipoAnexoNovo === opt.value ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <label className="border-2 border-dashed border-outline-variant rounded-2xl p-8 bg-surface-container-lowest/50 hover:bg-surface-container-low transition-colors duration-300 flex flex-col items-center justify-center text-center cursor-pointer group">
          <div className="w-16 h-16 rounded-full bg-primary-container/20 flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300">
            <span className="material-symbols-outlined text-4xl text-primary">upload_file</span>
          </div>
          <h4 className="font-bold mb-1">{enviandoAnexo ? 'Enviando...' : `Enviar ${ANEXO_OPTIONS.find((o) => o.value === tipoAnexoNovo)?.label}`}</h4>
          <p className="text-on-surface-variant mb-4 text-sm">Clique pra escolher o PDF do seu dispositivo</p>
          <span className="bg-primary text-on-primary font-bold text-sm py-2.5 px-5 rounded-full hover:opacity-90 transition-colors shadow-sm flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">add</span> Escolher Arquivo
          </span>
          <input ref={inputRef} accept="application/pdf" className="hidden" type="file" disabled={enviandoAnexo} onChange={(e) => handleArquivoEscolhido(e.target.files?.[0])} />
        </label>
      </section>
    </div>
  );
}
