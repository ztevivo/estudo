'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast } from '@/components/ui';
import { DicaEstudo } from '@/components/estudo/DicaEstudo';
import { createFase, updateFase } from '@/lib/supabase/estudo';
import { FORMATO_QUESTOES_LABEL } from '@/types/estudo';
import type { Fase, FormatoQuestoesFase, SituacaoUsuarioFase } from '@/types/estudo';

interface FaseFormProps {
  concursoId: string;
  cargoId: string;
  fase?: Fase;
  cargoNome?: string;
}

function situacaoOptions(categoria: 'prova' | 'administrativa'): { value: SituacaoUsuarioFase; label: string; icon: string }[] {
  return [
    { value: 'aguardando', label: 'Aguardando', icon: 'schedule' },
    { value: 'fez_a_prova', label: 'Realizada', icon: 'check_circle' },
    // Mesmo valor 'nao_fez' no banco, mas o rótulo muda de acordo com
    // o contexto — pedido em 17/set/2026: pra fase
    // administrativa (ex: Isenção da Inscrição), "Não se aplica" faz
    // muito mais sentido do que "Não Compareceu", que é pensado pra
    // prova.
    categoria === 'administrativa'
      ? { value: 'nao_fez', label: 'Não se Aplica', icon: 'block' }
      : { value: 'nao_fez', label: 'Não Compareceu', icon: 'cancel' },
  ];
}

// Pedido em 17/set/2026: em vez de digitar o nome da fase
// toda vez, oferece uma lista pré-definida — escolher um item já
// preenche o nome E o modelo de página certo junto. "Outra" libera o
// campo de texto livre pra quem tiver uma fase fora dessa lista.
export type ModeloPagina = 'questoes' | 'discursiva_temas' | 'objetiva_e_discursiva' | 'taf' | 'psicologica' | 'exames_medicos' | 'investigacao_social' | 'titulos' | 'curso_formacao' | 'heteroidentificacao' | 'nomeacao_posse' | 'prova_pratica' | 'prazo_administrativo' | 'convocacao_resultado' | 'generico';

export const TIPOS_PROVA: { nome: string; modelo: ModeloPagina }[] = [
  { nome: 'Prova Objetiva', modelo: 'questoes' },
  { nome: 'Prova Discursiva', modelo: 'discursiva_temas' },
  { nome: 'Prova Objetiva e Discursiva (mesmo dia)', modelo: 'objetiva_e_discursiva' },
  { nome: 'Teste de Aptidão Física (TAF)', modelo: 'taf' },
  { nome: 'Avaliação Psicológica', modelo: 'psicologica' },
  { nome: 'Exames Médicos, Clínicos e Odontológicos', modelo: 'exames_medicos' },
  { nome: 'Investigação Social e Documental', modelo: 'investigacao_social' },
  { nome: 'Prova de Títulos / Análise Curricular', modelo: 'titulos' },
  { nome: 'Curso de Formação', modelo: 'curso_formacao' },
  { nome: 'Procedimento de Heteroidentificação', modelo: 'heteroidentificacao' },
  { nome: 'Nomeação e Posse', modelo: 'nomeacao_posse' },
  { nome: 'Prova Prática Específica', modelo: 'prova_pratica' },
];

// "Fluxo do Concurso" — marcos administrativos ainda sem página
// própria de visualização (isso vem numa etapa seguinte).
export const TIPOS_ADMINISTRATIVA: { nome: string; modelo: ModeloPagina }[] = [
  { nome: 'Período de Inscrições', modelo: 'prazo_administrativo' },
  { nome: 'Solicitação de Isenção da Inscrição', modelo: 'prazo_administrativo' },
  { nome: 'Pagamento da Inscrição', modelo: 'prazo_administrativo' },
  { nome: 'Convocação / Divulgação de Locais', modelo: 'convocacao_resultado' },
  { nome: 'Publicação do Edital', modelo: 'convocacao_resultado' },
  { nome: 'Publicação do Gabarito Preliminar', modelo: 'convocacao_resultado' },
  { nome: 'Publicação do Gabarito Definitivo', modelo: 'convocacao_resultado' },
  { nome: 'Publicação do Resultado Preliminar', modelo: 'convocacao_resultado' },
  { nome: 'Publicação do Resultado Definitivo', modelo: 'convocacao_resultado' },
];

// 02/out/2026 — formato das questões é da PROVA inteira (C/E, A–E,
// A–D, discursiva). Só faz sentido nos modelos de página que têm
// questões; "generico" entra porque é o que sobra pra fase "Outra".
const MODELOS_COM_QUESTOES: ModeloPagina[] = ['questoes', 'objetiva_e_discursiva', 'discursiva_temas', 'generico'];

export function FaseForm({ concursoId, cargoId, fase, cargoNome }: FaseFormProps) {
  const router = useRouter();
  const isEdit = !!fase;

  const [tipoFase, setTipoFase] = useState(fase?.tipo_fase || '');
  const [categoria, setCategoria] = useState<'prova' | 'administrativa'>(fase?.categoria || 'prova');
  const [modeloPagina, setModeloPagina] = useState<ModeloPagina>(fase?.modelo_pagina || 'questoes');
  // Se o tipo_fase salvo bate com um item da lista pré-definida da
  // categoria certa, começa com ele selecionado; senão, começa em
  // "outra" (mostra o campo de texto livre) — isso cobre fase
  // existente com nome digitado à mão antes dessa lista existir.
  const [tipoPredefinido, setTipoPredefinido] = useState<string>(() => {
    if (!fase) return categoria === 'prova' ? TIPOS_PROVA[0].nome : TIPOS_ADMINISTRATIVA[0].nome;
    const lista = (fase.categoria === 'prova' ? TIPOS_PROVA : TIPOS_ADMINISTRATIVA).map((t) => t.nome);
    return lista.includes(fase.tipo_fase) ? fase.tipo_fase : 'outra';
  });
  const [dataFase, setDataFase] = useState(fase?.data_fase || '');
  const [ordem, setOrdem] = useState(fase?.ordem?.toString() || '');
  const [situacaoUsuario, setSituacaoUsuario] = useState<SituacaoUsuarioFase>(fase?.situacao_usuario || 'aguardando');
  const [resultadoStatus, setResultadoStatus] = useState(fase?.resultado_status || '');
  const [nota, setNota] = useState(fase?.nota?.toString() || '');
  const [classificacao, setClassificacao] = useState(fase?.classificacao?.toString() || '');
  const [formatoQuestoes, setFormatoQuestoes] = useState<FormatoQuestoesFase | ''>(fase?.formato_questoes || '');
  const mostrarFormato = categoria === 'prova' && MODELOS_COM_QUESTOES.includes(modeloPagina);

  const [loading, setLoading] = useState(false);
  const [showToast, setShowToast] = useState(false);

  async function handleSubmit() {
    if (!tipoFase.trim()) {
      setShowToast(true);
      setTimeout(() => setShowToast(false), 3000);
      return;
    }

    setLoading(true);
    try {
      const input = {
        tipo_fase: tipoFase.trim(),
        data_fase: dataFase || null,
        ordem: ordem ? parseInt(ordem, 10) : undefined,
        categoria,
        modelo_pagina: modeloPagina,
        situacao_usuario: situacaoUsuario,
        resultado_status: resultadoStatus.trim() || null,
        nota: nota ? parseFloat(nota) : null,
        classificacao: classificacao ? parseInt(classificacao, 10) : null,
        formato_questoes: mostrarFormato ? formatoQuestoes || null : null,
      };

      const salva = isEdit && fase ? await updateFase(fase.id, input) : await createFase({ cargo_id: cargoId, ...input });
      router.push(`/estudo/${concursoId}/cargos/${cargoId}/fases/${salva.id}`);
      router.refresh();
    } catch (err) {
      console.error('Erro ao salvar fase:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setLoading(false);
    }
  }

  const inputClasse = 'w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-secondary-container focus:border-secondary transition-colors';
  const labelClasse = 'block text-label-sm font-bold text-on-surface-variant mb-2 uppercase';

  return (
    <div className="pt-6 pb-16 space-y-6">
      <div className="flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-secondary-container flex items-center justify-center shadow-sm shrink-0">
          <span className="material-symbols-outlined text-on-secondary-container text-3xl">edit_document</span>
        </div>
        <div>
          <h2 className="font-headline font-bold text-xl">{isEdit ? 'Editar Fase' : 'Nova Fase'}</h2>
          {cargoNome && <p className="text-on-surface-variant">{cargoNome}{isEdit ? ` · ${tipoFase || 'Fase'}` : ''}</p>}
        </div>
      </div>

      {!isEdit && (
        <DicaEstudo texto="Cada fase é uma etapa da prova (objetiva, discursiva, títulos...). Cadastre uma por vez — dá pra editar tudo depois." />
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Informações da Fase */}
        <div className="bg-surface-container-lowest rounded-2xl p-6 estudo-shadow md:col-span-8 flex flex-col gap-6">
          <h3 className="font-bold text-primary border-b border-surface-container pb-2">Informações da Fase</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClasse}>Tipo da Fase *</label>
              <select
                value={tipoPredefinido}
                onChange={(e) => {
                  const valor = e.target.value;
                  setTipoPredefinido(valor);
                  if (valor === 'outra') {
                    setTipoFase('');
                    return;
                  }
                  const lista = categoria === 'prova' ? TIPOS_PROVA : TIPOS_ADMINISTRATIVA;
                  const match = lista.find((t) => t.nome === valor)!;
                  setTipoFase(match.nome);
                  setModeloPagina(match.modelo);
                }}
                className={inputClasse}
              >
                {(categoria === 'prova' ? TIPOS_PROVA : TIPOS_ADMINISTRATIVA).map((t) => (
                  <option key={t.nome} value={t.nome}>{t.nome}</option>
                ))}
                <option value="outra">Outra (digitar nome)</option>
              </select>
              {tipoPredefinido === 'outra' && (
                <input value={tipoFase} onChange={(e) => setTipoFase(e.target.value)} placeholder="Nome da fase" className={`${inputClasse} mt-2`} />
              )}
            </div>
            <div>
              <label className={labelClasse}>Data de Realização</label>
              <input type="date" value={dataFase} onChange={(e) => setDataFase(e.target.value)} className={inputClasse} />
            </div>
          </div>
          <div>
            <label className={`${labelClasse} mb-3`}>Categoria</label>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => { setCategoria('prova'); setTipoPredefinido(TIPOS_PROVA[0].nome); setTipoFase(TIPOS_PROVA[0].nome); setModeloPagina(TIPOS_PROVA[0].modelo); }}
                className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-full border transition-colors ${
                  categoria === 'prova' ? 'bg-primary-container border-primary text-on-primary-container font-bold' : 'border-outline-variant text-on-surface-variant hover:bg-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-sm">quiz</span> Prova (Jornada de Fases e Provas)
              </button>
              <button
                type="button"
                onClick={() => { setCategoria('administrativa'); setTipoPredefinido(TIPOS_ADMINISTRATIVA[0].nome); setTipoFase(TIPOS_ADMINISTRATIVA[0].nome); setModeloPagina(TIPOS_ADMINISTRATIVA[0].modelo); }}
                className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-full border transition-colors ${
                  categoria === 'administrativa' ? 'bg-secondary-container border-secondary text-on-secondary-container font-bold' : 'border-outline-variant text-on-surface-variant hover:bg-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-sm">event_note</span> Administrativa (Fluxo do Concurso)
              </button>
            </div>
            <p className="text-xs text-on-surface-variant mt-1 ml-1">
              Prova = você estuda e realiza (Objetiva, Discursiva, TAF...), entra no cadeado. Administrativa = prazo/marco do concurso
              (inscrição, isenção, pagamento, resultado), só um aviso, sem cadeado.
            </p>
          </div>
          {mostrarFormato && (
            <div>
              <label className={labelClasse}>Formato das questões</label>
              <select
                value={formatoQuestoes}
                onChange={(e) => setFormatoQuestoes(e.target.value as FormatoQuestoesFase | '')}
                className={`${inputClasse} sm:max-w-sm`}
              >
                <option value="">Não informado</option>
                {(Object.keys(FORMATO_QUESTOES_LABEL) as FormatoQuestoesFase[]).map((f) => (
                  <option key={f} value={f}>{FORMATO_QUESTOES_LABEL[f]}</option>
                ))}
              </select>
              <p className="text-xs text-on-surface-variant mt-1 ml-1">
                Vale pra prova inteira — as questões novas dessa fase já nascem nesse formato (dá pra mudar uma questão específica no cadastro dela).
              </p>
            </div>
          )}
          {isEdit && (
            <div>
              <label className={labelClasse}>Posição na Sequência</label>
              <input type="number" min={1} value={ordem} onChange={(e) => setOrdem(e.target.value)} placeholder="1, 2, 3..." className={`${inputClasse} max-w-[140px]`} />
              <p className="text-xs text-on-surface-variant mt-1 ml-1">
                Define quando essa fase libera — a de posição 2 só destrava depois que a 1 for marcada como realizada. Útil pra corrigir a
                ordem depois de importar um cronograma que já tinha fase cadastrada antes.
              </p>
            </div>
          )}
          <div>
            <label className={`${labelClasse} mb-3`}>Situação Atual</label>
            <div className="flex flex-wrap gap-3">
              {situacaoOptions(categoria).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSituacaoUsuario(opt.value)}
                  className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-full border transition-colors ${
                    situacaoUsuario === opt.value ? 'bg-primary-container border-primary text-on-primary-container font-bold' : 'border-outline-variant text-on-surface-variant hover:bg-surface-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-sm">{opt.icon}</span> {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Desempenho */}
        <div className="bg-gradient-to-br from-surface-container-lowest to-surface-container rounded-2xl p-6 estudo-shadow md:col-span-4 flex flex-col gap-6">
          <h3 className="font-bold text-primary border-b border-outline-variant/30 pb-2 flex items-center gap-2">
            <span className="material-symbols-outlined">emoji_events</span> Desempenho
          </h3>
          <div>
            <label className={labelClasse}>Resultado</label>
            <input value={resultadoStatus} onChange={(e) => setResultadoStatus(e.target.value)} placeholder="Ex: aprovado, reprovado..." className={inputClasse} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClasse}>Nota</label>
              <input type="number" step="0.01" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="0,00" className={`${inputClasse} text-center font-bold`} />
            </div>
            <div>
              <label className={labelClasse}>Classificação</label>
              <input type="number" value={classificacao} onChange={(e) => setClassificacao(e.target.value)} placeholder="1º" className={`${inputClasse} text-center font-bold`} />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row justify-end gap-4 pt-4 border-t border-surface-container">
        <button type="button" onClick={() => router.back()} className="py-2.5 px-5 rounded-full text-sm text-on-surface-variant font-bold hover:bg-surface-variant transition-colors">Cancelar</button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={loading}
          className="bg-primary text-on-primary rounded-full py-2.5 px-5 text-sm font-bold shadow-md shadow-primary/20 hover:opacity-90 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-lg">save</span> {loading ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Cadastrar Fase'}
        </button>
      </div>

      {showToast && (
        <Toast message="Ops!" subtitle="Digite o tipo da fase." type="error" onClose={() => setShowToast(false)} />
      )}
    </div>
  );
}
