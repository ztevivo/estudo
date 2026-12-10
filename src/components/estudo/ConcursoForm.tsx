'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Toast } from '@/components/ui';
import { DicaEstudo } from '@/components/estudo/DicaEstudo';
import { createConcurso, updateConcurso } from '@/lib/supabase/estudo';
import { uploadImage } from '@/lib/supabase/storage';
import { listarModelosAvaliacao } from '@/lib/supabase/estudo-modelos-avaliacao';
import type { Concurso, StatusInteresseConcurso } from '@/types/estudo';

interface ConcursoFormProps {
  concurso?: Concurso;
}

const STATUS_OPTIONS: { value: StatusInteresseConcurso; label: string; icon: string }[] = [
  { value: 'avaliando', label: 'Avaliando', icon: 'visibility' },
  { value: 'vou_fazer', label: 'Vou fazer', icon: 'done_outline' },
  { value: 'nao_vou_fazer', label: 'Não vou fazer', icon: 'close' },
  { value: 'passado', label: 'Concurso passado', icon: 'history' },
];

export function ConcursoForm({ concurso }: ConcursoFormProps) {
  const router = useRouter();
  const isEdit = !!concurso;

  const [nome, setNome] = useState(concurso?.nome || '');
  const [orgao, setOrgao] = useState(concurso?.orgao || '');
  const [banca, setBanca] = useState(concurso?.banca || '');
  const [linkOficial, setLinkOficial] = useState(concurso?.link_oficial || '');
  const [dataPublicacaoEdital, setDataPublicacaoEdital] = useState(concurso?.data_publicacao_edital || '');
  const [dataInscricaoInicio, setDataInscricaoInicio] = useState(concurso?.data_inscricao_inicio || '');
  const [dataInscricaoFim, setDataInscricaoFim] = useState(concurso?.data_inscricao_fim || '');
  const [valorInscricao, setValorInscricao] = useState(concurso?.valor_inscricao?.toString() || '');
  const [vencimentoInscricao, setVencimentoInscricao] = useState(concurso?.data_vencimento_inscricao || '');
  const [statusInteresse, setStatusInteresse] = useState<StatusInteresseConcurso>(concurso?.status_interesse || 'avaliando');
  const [imagemUrl, setImagemUrl] = useState<string | null>(concurso?.imagem_url || null);
  const [imagemArquivo, setImagemArquivo] = useState<File | null>(null);
  const [imagemPreview, setImagemPreview] = useState<string | null>(concurso?.imagem_url || null);
  const [enviandoImagem, setEnviandoImagem] = useState(false);
  /** Bancas que já têm modelo de avaliação registrado (sugestão no campo Banca). */
  const [bancasComModelo, setBancasComModelo] = useState<string[]>([]);

  useEffect(() => {
    listarModelosAvaliacao().then((ms) => {
      const vistas = new Map<string, string>();
      ms.forEach((m) => { const k = m.banca.trim().toLowerCase(); if (k && !vistas.has(k)) vistas.set(k, m.banca.trim()); });
      setBancasComModelo(Array.from(vistas.values()).sort((a, b) => a.localeCompare(b, 'pt-BR')));
    });
  }, []);

  const [loading, setLoading] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState({ message: '', subtitle: '', type: 'error' as 'success' | 'error' });

  function erro(subtitle: string) {
    setToastMessage({ message: 'Ops!', subtitle, type: 'error' });
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  }

  function handleEscolherImagem(file: File | null) {
    if (!file) return;
    setImagemArquivo(file);
    setImagemPreview(URL.createObjectURL(file));
  }

  function handleRemoverImagem() {
    setImagemArquivo(null);
    setImagemPreview(null);
    setImagemUrl(null);
  }

  async function handleSubmit() {
    if (!nome.trim()) {
      erro('Digite o nome do concurso.');
      return;
    }

    setLoading(true);
    try {
      let imagemFinal = imagemUrl;
      if (imagemArquivo) {
        setEnviandoImagem(true);
        imagemFinal = await uploadImage(imagemArquivo, 'concursos');
        setEnviandoImagem(false);
      }

      const input = {
        nome: nome.trim(),
        orgao: orgao.trim() || null,
        banca: banca.trim() || null,
        link_oficial: linkOficial.trim() || null,
        data_publicacao_edital: dataPublicacaoEdital || null,
        data_inscricao_inicio: dataInscricaoInicio || null,
        data_inscricao_fim: dataInscricaoFim || null,
        valor_inscricao: valorInscricao ? parseFloat(valorInscricao.replace(',', '.')) : null,
        data_vencimento_inscricao: vencimentoInscricao || null,
        status_interesse: statusInteresse,
        imagem_url: imagemFinal,
      };

      if (isEdit && concurso) {
        await updateConcurso(concurso.id, input);
        router.push(`/estudo/${concurso.id}`);
      } else {
        const novo = await createConcurso(input);
        router.push(`/estudo/${novo.id}`);
      }
      router.refresh();
    } catch (err) {
      console.error('Erro ao salvar concurso:', err);
      erro('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }

  const inputClasse = 'w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-secondary focus:border-secondary transition-colors';
  const labelClasse = 'block text-label-sm font-bold text-on-surface-variant mb-2 uppercase';

  return (
    <div className="pt-6 pb-16 flex justify-center">
      <div className="w-full max-w-2xl bg-surface-container-lowest rounded-3xl estudo-shadow p-6 md:p-10 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary-container/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-secondary-container/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="mb-8 flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-primary-container flex items-center justify-center text-on-primary-container shrink-0">
              <span className="material-symbols-outlined text-2xl">edit_document</span>
            </div>
            <div>
              <h2 className="font-headline font-bold text-xl">{isEdit ? 'Editar Concurso' : 'Novo Concurso'}</h2>
              <p className="text-on-surface-variant">Cadastre os detalhes do edital para acompanhar.</p>
            </div>
          </div>

          {!isEdit && (
            <Link
              href="/estudo/catalogo"
              className="mb-4 flex items-center gap-3 p-4 rounded-2xl bg-secondary-container/50 border border-secondary-container hover:border-secondary transition-colors"
            >
              <span className="material-symbols-outlined text-secondary">library_books</span>
              <span className="flex-1 text-sm text-on-surface">
                <strong>Antes de cadastrar à mão, veja se o concurso já está no catálogo.</strong>{' '}
                <span className="text-on-surface-variant">Lá ele vem pronto, com etapas, conteúdo e regras.</span>
              </span>
              <span className="text-xs font-bold text-secondary shrink-0">Ver catálogo →</span>
            </Link>
          )}

          {!isEdit && (
            <DicaEstudo texto="Comece pelas informações gerais. Se não tiver o edital completo ainda, pode adicionar só o que sabe e completar depois!" className="mb-6" />
          )}

          <div className="space-y-6">
            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <div>
                <label className={labelClasse}>Imagem do Concurso</label>
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center border border-outline-variant/30">
                    {imagemPreview ? (
                      <img src={imagemPreview} alt="Prévia do concurso" className="w-full h-full object-cover" />
                    ) : (
                      <span className="material-symbols-outlined text-3xl text-outline">image</span>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className="px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-sm font-bold cursor-pointer w-fit">
                      {imagemPreview ? 'Trocar imagem' : 'Escolher imagem'}
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleEscolherImagem(e.target.files?.[0] || null)} />
                    </label>
                    {imagemPreview && (
                      <button type="button" onClick={handleRemoverImagem} className="text-xs font-bold text-error text-left">
                        Remover imagem
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <label className={labelClasse}>Nome do Concurso *</label>
                <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: Receita Federal, Tribunal de Justiça..." className={inputClasse} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasse}>Órgão</label>
                  <input value={orgao} onChange={(e) => setOrgao(e.target.value)} placeholder="Ex: RFB, TJ-SP..." className={inputClasse} />
                </div>
                <div>
                  <label className={labelClasse}>Banca Organizadora</label>
                  <input value={banca} onChange={(e) => setBanca(e.target.value)} placeholder="Ex: FGV, Cebraspe, FCC..." className={inputClasse} list="bancas-com-modelo" />
                  <datalist id="bancas-com-modelo">{bancasComModelo.map((b) => <option key={b} value={b} />)}</datalist>
                </div>
              </div>
              <div>
                <label className={labelClasse}>Link do Edital</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <span className="material-symbols-outlined text-outline">link</span>
                  </span>
                  <input value={linkOficial} onChange={(e) => setLinkOficial(e.target.value)} placeholder="https://..." className={`${inputClasse} pl-10`} />
                </div>
              </div>
            </div>

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <h3 className="font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">calendar_month</span> Datas Importantes
              </h3>
              <div>
                <label className={labelClasse}>Data de Publicação</label>
                <input type="date" value={dataPublicacaoEdital} onChange={(e) => setDataPublicacaoEdital(e.target.value)} className={`${inputClasse} md:w-1/2`} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasse}>Início das Inscrições</label>
                  <input type="date" value={dataInscricaoInicio} onChange={(e) => setDataInscricaoInicio(e.target.value)} className={inputClasse} />
                </div>
                <div>
                  <label className={labelClasse}>Fim das Inscrições</label>
                  <input type="date" value={dataInscricaoFim} onChange={(e) => setDataInscricaoFim(e.target.value)} className={inputClasse} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelClasse}>Valor da Inscrição (R$)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={valorInscricao}
                  onChange={(e) => setValorInscricao(e.target.value.replace(/[^0-9,.]/g, ''))}
                  placeholder="Ex: 180,00"
                  className={inputClasse}
                />
                <p className="text-xs text-on-surface-variant mt-1">Ajuda a planejar quanto vai sair no mês do pagamento.</p>
              </div>
              <div>
                <label className={labelClasse}>Vencimento do Boleto</label>
                <input type="date" value={vencimentoInscricao} onChange={(e) => setVencimentoInscricao(e.target.value)} className={inputClasse} />
                <p className="text-xs text-on-surface-variant mt-1">A página do concurso avisa quando estiver perto de vencer.</p>
              </div>
              </div>
            </div>

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <label className={`${labelClasse} mb-3`}>Status de Interesse</label>
              <div className="flex flex-wrap gap-3">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusInteresse(opt.value)}
                    className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-full border transition-colors ${
                      statusInteresse === opt.value ? 'bg-primary-container border-primary-container text-on-primary-container font-bold' : 'border-outline-variant text-on-surface-variant hover:bg-surface-variant/30'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm">{opt.icon}</span> {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-6 flex flex-col-reverse md:flex-row justify-end gap-4 mt-8 border-t border-surface-variant/50">
            <button type="button" onClick={() => router.back()} className="w-full md:w-auto px-5 py-2.5 rounded-full text-sm font-bold text-on-surface-variant hover:bg-surface-variant/50 transition-colors">
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={loading}
              className="w-full md:w-auto px-5 py-2.5 rounded-full text-sm font-bold bg-primary text-on-primary shadow-lg shadow-primary/20 hover:opacity-90 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-lg">save</span> {enviandoImagem ? 'Enviando imagem...' : loading ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Salvar Concurso'}
            </button>
          </div>
        </div>
      </div>

      {showToast && (
        <Toast message={toastMessage.message} subtitle={toastMessage.subtitle} type={toastMessage.type} onClose={() => setShowToast(false)} />
      )}
    </div>
  );
}
