'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast } from '@/components/ui';
import { CurrencyInput } from '@/components/ui/CurrencyInput';
import { uploadImage } from '@/lib/supabase/storage';
import { createCargo, updateCargo } from '@/lib/supabase/estudo';
import { ESCOLARIDADE_LABEL, type Cargo, type EscolaridadeCargo } from '@/types/estudo';

interface CargoFormProps {
  concursoId: string;
  cargo?: Cargo;
}

export function CargoForm({ concursoId, cargo }: CargoFormProps) {
  const router = useRouter();
  const isEdit = !!cargo;

  const [nomeCargo, setNomeCargo] = useState(cargo?.nome_cargo || '');
  const [vagasGerais, setVagasGerais] = useState(cargo?.vagas_gerais?.toString() || '');
  const [vagasCadastroReserva, setVagasCadastroReserva] = useState(cargo?.vagas_cadastro_reserva?.toString() || '');
  const [remuneracao, setRemuneracao] = useState(cargo?.remuneracao != null ? cargo.remuneracao.toFixed(2).replace('.', ',') : '');
  const [valorInscricao, setValorInscricao] = useState(cargo?.valor_inscricao != null ? cargo.valor_inscricao.toFixed(2).replace('.', ',') : '');
  const [requisitos, setRequisitos] = useState(cargo?.requisitos || '');
  const [escolaridade, setEscolaridade] = useState<EscolaridadeCargo | ''>(cargo?.escolaridade || '');
  const [imagemUrl, setImagemUrl] = useState<string | null>(cargo?.imagem_url || null);
  const [imagemArquivo, setImagemArquivo] = useState<File | null>(null);
  const [imagemPreview, setImagemPreview] = useState<string | null>(cargo?.imagem_url || null);
  const [enviandoImagem, setEnviandoImagem] = useState(false);

  const [loading, setLoading] = useState(false);
  const [showToast, setShowToast] = useState(false);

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
    if (!nomeCargo.trim()) {
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
      return;
    }

    setLoading(true);
    try {
      let imagemFinal = imagemUrl;
      if (imagemArquivo) {
        setEnviandoImagem(true);
        imagemFinal = await uploadImage(imagemArquivo, 'cargos');
        setEnviandoImagem(false);
      }

      const input = {
        nome_cargo: nomeCargo.trim(),
        vagas_gerais: vagasGerais ? parseInt(vagasGerais, 10) : null,
        vagas_cadastro_reserva: vagasCadastroReserva ? parseInt(vagasCadastroReserva, 10) : null,
        remuneracao: remuneracao ? Number(remuneracao.replace(',', '.')) : null,
        valor_inscricao: valorInscricao ? Number(valorInscricao.replace(',', '.')) : null,
        requisitos: requisitos.trim() || null,
        escolaridade: escolaridade || null,
        imagem_url: imagemFinal,
      };

      if (isEdit && cargo) {
        await updateCargo(cargo.id, input);
      } else {
        await createCargo({ concurso_id: concursoId, ...input });
      }
      router.push(`/estudo/${concursoId}`);
      router.refresh();
    } catch (err) {
      console.error('Erro ao salvar cargo:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }

  const inputClasse = 'w-full bg-surface-container-lowest border border-outline-variant rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-secondary focus:border-secondary transition-colors';
  const labelClasse = 'block text-label-sm font-bold text-on-surface-variant mb-2 uppercase';

  return (
    <div className="pt-6 pb-16 flex justify-center">
      <div className="w-full max-w-2xl bg-surface-container-lowest rounded-3xl estudo-shadow p-6 md:p-10 relative overflow-hidden">
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-secondary-container/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-primary-container/20 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="mb-8 flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container shrink-0">
              <span className="material-symbols-outlined text-2xl">badge</span>
            </div>
            <div>
              <h2 className="font-headline font-bold text-xl">{isEdit ? 'Editar Cargo' : 'Novo Cargo'}</h2>
              <p className="text-on-surface-variant">Detalhes de vagas, remuneração e requisitos.</p>
            </div>
          </div>

          <div className="space-y-6">
            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <label className={labelClasse}>Imagem do Cargo</label>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-surface-container overflow-hidden shrink-0 flex items-center justify-center border border-outline-variant/30">
                  {imagemPreview ? (
                    <img src={imagemPreview} alt="Prévia do cargo" className="w-full h-full object-cover" />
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

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <label className={labelClasse}>Nome do Cargo *</label>
              <input value={nomeCargo} onChange={(e) => setNomeCargo(e.target.value)} placeholder="Ex: Analista Judiciário, Técnico..." className={inputClasse} />
            </div>

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <h3 className="font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">groups</span> Vagas
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasse}>Vagas Gerais</label>
                  <input type="number" value={vagasGerais} onChange={(e) => setVagasGerais(e.target.value)} placeholder="0" className={`${inputClasse} text-center font-bold`} />
                </div>
                <div>
                  <label className={labelClasse}>Cadastro Reserva</label>
                  <input type="number" value={vagasCadastroReserva} onChange={(e) => setVagasCadastroReserva(e.target.value)} placeholder="0" className={`${inputClasse} text-center font-bold`} />
                </div>
              </div>
            </div>

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <h3 className="font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">payments</span> Remuneração &amp; Inscrição
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClasse}>Remuneração (R$)</label>
                  <CurrencyInput value={remuneracao} onChange={setRemuneracao} placeholder="0,00" className={inputClasse} />
                </div>
                <div>
                  <label className={labelClasse}>Valor da Inscrição (R$)</label>
                  <CurrencyInput value={valorInscricao} onChange={setValorInscricao} placeholder="0,00" className={inputClasse} />
                </div>
              </div>
            </div>

            <div className="space-y-4 bg-surface-container-low p-6 rounded-2xl border border-surface-variant/50">
              <label className={labelClasse}>Escolaridade</label>
              <select
                value={escolaridade}
                onChange={(e) => setEscolaridade(e.target.value as EscolaridadeCargo | '')}
                className={`${inputClasse} bg-surface-container-lowest`}
              >
                <option value="">Selecione...</option>
                {(Object.keys(ESCOLARIDADE_LABEL) as EscolaridadeCargo[]).map((key) => (
                  <option key={key} value={key}>{ESCOLARIDADE_LABEL[key]}</option>
                ))}
              </select>

              <label className={labelClasse}>Requisitos (opcional)</label>
              <textarea
                value={requisitos}
                onChange={(e) => setRequisitos(e.target.value)}
                rows={3}
                placeholder="Ex: CNH categoria B, experiência mínima de 2 anos..."
                className={`${inputClasse} resize-y`}
              />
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
              <span className="material-symbols-outlined text-lg">save</span> {enviandoImagem ? 'Enviando imagem...' : loading ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Salvar Cargo'}
            </button>
          </div>
        </div>
      </div>

      {showToast && (
        <Toast message="Ops!" subtitle="Digite o nome do cargo." type="error" onClose={() => setShowToast(false)} />
      )}
    </div>
  );
}
