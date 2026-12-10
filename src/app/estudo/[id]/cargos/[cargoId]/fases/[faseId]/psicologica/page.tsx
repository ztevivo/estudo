'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, getFases,
  getEtapaConfig, salvarEtapaConfig,
  getPsicoItens, salvarPsicoItem, excluirPsicoItem,
} from '@/lib/supabase/estudo';
import type { Fase, Cargo, Concurso, EtapaConfig, PsicoItem, TipoPsicoItem } from '@/types/estudo';
import { formatDate, diasEntreHojeE } from '@/lib/utils/format';

/** Avaliação Psicológica — redesenho do Stitch em 28/set/2026.
 *  Deixou de ser protótipo: aptidões do perfil profissiográfico,
 *  indicadores de contraindicação e baterias de testes são cadastrados
 *  por fase (estudo_fase_psico_item). Caráter, texto do edital,
 *  regulação e regras de recurso/devolutiva ficam em
 *  estudo_fase_etapa_config. */

const CARD = 'border border-surface-container-high shadow-[0_16px_36px_-10px_rgba(122,83,101,0.08)]';
const CAMPO = 'w-full bg-surface-container-low rounded-2xl px-4 py-3 text-sm text-on-surface border-0 focus:ring-2 focus:ring-secondary focus:bg-secondary-container/20 transition-all outline-none placeholder:text-outline-variant';

const CORES = [
  { circulo: 'bg-primary-container text-primary', tag: 'bg-primary-container text-on-primary-container', texto: 'text-primary' },
  { circulo: 'bg-tertiary-container text-tertiary', tag: 'bg-tertiary-container text-on-tertiary-container', texto: 'text-tertiary' },
  { circulo: 'bg-secondary-container text-secondary', tag: 'bg-secondary-container text-on-secondary-container', texto: 'text-secondary' },
];

const CARATER_LABEL: Record<NonNullable<EtapaConfig['carater']>, string> = {
  eliminatorio: 'Caráter Eliminatório: Recomendado ou Não Recomendado',
  classificatorio: 'Caráter Classificatório',
  eliminatorio_classificatorio: 'Caráter Eliminatório e Classificatório',
};

function iconeAptidao(nome: string): string {
  const n = nome.toLowerCase();
  if (n.includes('lider') || n.includes('decis') || n.includes('comando')) return 'military_tech';
  if (n.includes('emocion') || n.includes('estres') || n.includes('frustra')) return 'self_improvement';
  if (n.includes('racioc') || n.includes('lógic') || n.includes('logic') || n.includes('espacial')) return 'grid_view';
  if (n.includes('aten') || n.includes('percep')) return 'visibility';
  if (n.includes('social') || n.includes('coopera') || n.includes('relacion') || n.includes('equipe')) return 'diversity_3';
  if (n.includes('fadiga') || n.includes('resist') || n.includes('energia')) return 'battery_charging_full';
  if (n.includes('memó') || n.includes('memo')) return 'memory';
  return 'stars';
}

function iconeBateria(item: PsicoItem): string {
  const n = `${item.dimensao || ''} ${item.nome}`.toLowerCase();
  if (n.includes('personal') || n.includes('palogr') || n.includes('projetiv')) return 'draw';
  if (n.includes('aten')) return 'center_focus_strong';
  if (n.includes('intelig') || n.includes('memó') || n.includes('memo') || n.includes('racioc')) return 'memory';
  return 'psychology';
}

function nomeDaFase(fase: Fase | null): string {
  const t = (fase?.tipo_fase || '').replace(/_/g, ' ').trim();
  if (!t || /^psicol[oó]gica$/i.test(t)) return 'Avaliação Psicológica';
  return t;
}

const VAZIO_FORM = { nome: '', dimensao: '', criterio: '', descricao: '', recomendacao: '', instrumento: '' };

export default function AvaliacaoPsicologicaPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<number | null>(null);
  const [itens, setItens] = useState<PsicoItem[]>([]);
  const [config, setConfig] = useState<EtapaConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);

  // Formulário da seção 3
  const formRef = useRef<HTMLElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<TipoPsicoItem>('bateria');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [form, setForm] = useState(VAZIO_FORM);

  // Regras do edital
  const [modalRegras, setModalRegras] = useState(false);
  const [rCarater, setRCarater] = useState<EtapaConfig['carater']>(null);
  const [rDescricao, setRDescricao] = useState('');
  const [rRegulacao, setRRegulacao] = useState('');
  const [rRecurso, setRRecurso] = useState('');

  const carregarItens = useCallback(async () => setItens(await getPsicoItens(params.faseId)), [params.faseId]);

  useEffect(() => {
    async function carregar() {
      const [f, cg, cfg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId), getEtapaConfig(params.faseId)]);
      setFase(f);
      setCargo(cg);
      setConfig(cfg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (f) {
        const todas = await getFases(params.cargoId);
        const mesmas = todas.filter((x) => x.categoria === f.categoria);
        const i = mesmas.findIndex((x) => x.id === f.id);
        setPosicao(i >= 0 ? i + 1 : null);
      }
      await carregarItens();
      setLoading(false);
    }
    carregar();
  }, [params.faseId, params.cargoId, carregarItens]);

  function campo(k: keyof typeof VAZIO_FORM, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function limparForm(novoTipo?: TipoPsicoItem) {
    setEditandoId(null);
    setForm(VAZIO_FORM);
    if (novoTipo) setTipo(novoTipo);
  }

  function irParaForm(novoTipo?: TipoPsicoItem) {
    limparForm(novoTipo);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => nomeRef.current?.focus(), 300);
  }

  function editar(item: PsicoItem) {
    setTipo(item.tipo);
    setEditandoId(item.id);
    setForm({
      nome: item.nome, dimensao: item.dimensao || '', criterio: item.criterio || '',
      descricao: item.descricao || '', recomendacao: item.recomendacao || '', instrumento: item.instrumento || '',
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function salvar() {
    if (!form.nome.trim()) return;
    setSalvando(true);
    try {
      const ehBateria = tipo === 'bateria';
      await salvarPsicoItem({
        id: editandoId || undefined,
        fase_id: params.faseId,
        tipo,
        nome: form.nome.trim(),
        descricao: form.descricao.trim() || null,
        dimensao: ehBateria ? (form.dimensao.trim() || null) : null,
        criterio: ehBateria ? (form.criterio.trim() || null) : null,
        recomendacao: ehBateria ? (form.recomendacao.trim() || null) : null,
        instrumento: ehBateria ? (form.instrumento.trim() || null) : null,
      });
      limparForm();
      await carregarItens();
    } catch (err) {
      console.error('Erro ao salvar item da avaliação psicológica:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!editandoId) return;
    const item = itens.find((i) => i.id === editandoId);
    if (!confirm(`Excluir "${item?.nome || 'este item'}"?`)) return;
    if (await excluirPsicoItem(editandoId)) {
      limparForm();
      await carregarItens();
    } else {
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  async function alternarRealizado(item: PsicoItem) {
    try {
      await salvarPsicoItem({ id: item.id, fase_id: item.fase_id, tipo: item.tipo, nome: item.nome, realizado: !item.realizado });
      await carregarItens();
    } catch (err) {
      console.error('Erro ao marcar bateria:', err);
    }
  }

  function abrirRegras() {
    setRCarater(config?.carater || null);
    setRDescricao(config?.aviso_edital || '');
    setRRegulacao(config?.regulacao || '');
    setRRecurso(config?.recurso_info || '');
    setModalRegras(true);
  }

  async function salvarRegras() {
    setSalvando(true);
    try {
      const cfg = await salvarEtapaConfig(params.faseId, {
        carater: rCarater,
        aviso_edital: rDescricao.trim() || null,
        regulacao: rRegulacao.trim() || null,
        recurso_info: rRecurso.trim() || null,
      });
      setConfig(cfg);
      setModalRegras(false);
    } catch (err) {
      console.error('Erro ao salvar regras da avaliação psicológica:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const faseLabel = `${posicao ? `Fase ${posicao}: ` : ''}${nomeDaFase(fase)}`;
  const aptidoes = itens.filter((i) => i.tipo === 'aptidao');
  const contra = itens.filter((i) => i.tipo === 'contraindicacao');
  const baterias = itens.filter((i) => i.tipo === 'bateria');
  const linhasRecurso = (config?.recurso_info || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const dias = fase?.data_fase ? diasEntreHojeE(fase.data_fase) : NaN;

  const rotuloTipo: Record<TipoPsicoItem, string> = { bateria: 'Bateria de teste', aptidao: 'Aptidão requerida', contraindicacao: 'Contraindicação' };

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16">
      {/* Trilha + ações */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-8">
        <nav aria-label="Trilha" className="flex items-center gap-2 text-label-sm font-label-sm text-outline flex-wrap">
          <Link href="/estudo" className="hover:text-primary transition-colors">Concursos</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={base} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={`${base}/fases/${params.faseId}`} className="text-primary font-bold hover:underline">{faseLabel}</Link>
        </nav>
        <div className="flex items-center gap-3 flex-wrap">
          <Link href={base} className="tactile-bounce bg-surface-container-lowest hover:bg-surface-container-low border border-surface-container-high text-on-surface-variant px-4 py-2.5 rounded-full text-label-sm font-label-sm flex items-center gap-1.5 shadow-sm">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao Cargo
          </Link>
          <button type="button" onClick={() => irParaForm('bateria')} className="tactile-bounce bg-primary text-on-primary hover:bg-on-primary-fixed-variant px-5 py-2.5 rounded-full text-label-sm font-label-sm flex items-center gap-1.5 shadow-sm">
            <span className="material-symbols-outlined text-base">add</span> Adicionar Perfil / Bateria de Testes
          </button>
        </div>
      </div>

      {/* Hero */}
      <section className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 md:p-8 mb-10 relative overflow-hidden`}>
        <div className="absolute -right-10 -bottom-10 w-48 h-48 rounded-full bg-tertiary-container/30 pointer-events-none blur-2xl" />
        <div className="absolute right-20 -top-8 w-32 h-32 rounded-full bg-primary-container/30 pointer-events-none blur-xl" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-label-sm font-label-sm tracking-wide ${config?.carater ? 'bg-error-container text-on-error-container' : 'bg-surface-container text-on-surface-variant'}`}>
              <span className="material-symbols-outlined text-sm">{config?.carater ? 'warning' : 'help'}</span>
              {config?.carater ? CARATER_LABEL[config.carater] : 'Caráter não informado'}
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface tracking-tight">{faseLabel}</h1>
            <p className="text-body-md font-body-md text-on-surface-variant whitespace-pre-line">
              {config?.aviso_edital || 'Avaliação da adequação comportamental, cognitiva e emocional do candidato ao perfil do cargo. Cadastre aqui o que o edital descreve sobre esta etapa.'}
            </p>
            <button type="button" onClick={abrirRegras} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">edit</span> Editar regras do edital
            </button>
          </div>
          <div className="bg-surface-container-low/80 p-5 rounded-[1.5rem] border border-surface-container-high flex flex-col gap-3 min-w-[280px]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">event</span>
              </div>
              <div>
                <p className="text-label-sm font-label-sm text-outline">Data da Avaliação</p>
                <p className="font-body-lg text-body-lg text-on-surface font-bold">{fase?.data_fase ? formatDate(fase.data_fase) : 'A definir'}</p>
                {!Number.isNaN(dias) && <p className="text-[11px] text-on-surface-variant">{dias > 0 ? `Faltam ${dias} dias` : dias === 0 ? 'É hoje' : `Realizada há ${-dias} dias`}</p>}
              </div>
            </div>
            <div className="h-px bg-surface-container-high w-full" />
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">verified_user</span>
              </div>
              <div>
                <p className="text-label-sm font-label-sm text-outline">Regulação de Aplicação</p>
                <p className="text-label-sm font-label-sm text-secondary font-bold">{config?.regulacao || 'Não informada'}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="space-y-12">
        {/* 1. Perfil profissiográfico */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-label-sm font-label-sm">1</span>
              <h2 className="text-headline-md font-headline-md font-bold text-on-surface">Perfil Profissiográfico{cargo ? ` — ${cargo.nome_cargo.split(/[–-]/)[0].trim()}` : ''}</h2>
            </div>
            <span className="text-label-sm font-label-sm text-outline">{aptidoes.length} aptidões · {contra.length} contraindicações</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className={`${CARD} lg:col-span-2 bg-surface-container-lowest rounded-[2rem] p-6 space-y-6`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-primary font-bold">
                  <span className="material-symbols-outlined text-xl">stars</span>
                  <h3 className="text-body-lg font-body-lg">Mapeamento das Aptidões Requeridas</h3>
                </div>
                <button type="button" onClick={() => irParaForm('aptidao')} className="text-xs font-bold text-primary hover:underline">+ Aptidão</button>
              </div>
              {aptidoes.length === 0 ? (
                <p className="text-sm text-on-surface-variant p-4 rounded-2xl border border-dashed border-outline-variant text-center">Nenhuma aptidão cadastrada. Copie do edital o perfil exigido para o cargo.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {aptidoes.map((a, i) => (
                    <button key={a.id} type="button" onClick={() => editar(a)} className={`text-left p-4 rounded-[1.5rem] bg-surface-container-low border flex items-start gap-3 hover:border-primary/40 transition-colors ${editandoId === a.id ? 'border-primary' : 'border-surface-container-high/60'}`}>
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${CORES[i % 3].circulo}`}>
                        <span className="material-symbols-outlined text-base">{iconeAptidao(a.nome)}</span>
                      </div>
                      <div>
                        <h4 className="font-bold text-on-surface text-sm">{a.nome}</h4>
                        {a.descricao && <p className="text-label-sm font-label-sm text-on-surface-variant mt-1">{a.descricao}</p>}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 space-y-4 flex flex-col justify-between`}>
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2 text-error font-bold">
                    <span className="material-symbols-outlined text-xl">block</span>
                    <h3 className="text-body-lg font-body-lg">Indicadores de Contraindicação</h3>
                  </div>
                  <button type="button" onClick={() => irParaForm('contraindicacao')} className="text-xs font-bold text-error hover:underline shrink-0">+ Indicador</button>
                </div>
                {contra.length === 0 ? (
                  <p className="text-sm text-on-surface-variant p-4 rounded-2xl border border-dashed border-outline-variant text-center">Nenhum indicador cadastrado.</p>
                ) : (
                  <ul className="space-y-3">
                    {contra.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => editar(c)} className={`w-full text-left p-3 rounded-2xl bg-error-container/40 border flex items-start gap-3 hover:border-error/50 ${editandoId === c.id ? 'border-error' : 'border-error/20'}`}>
                          <span className="material-symbols-outlined text-error text-base shrink-0 mt-0.5">cancel</span>
                          <div>
                            <strong className="text-sm text-on-error-container block">{c.nome}</strong>
                            {c.descricao && <span className="text-label-sm font-label-sm text-on-surface-variant">{c.descricao}</span>}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {contra.length > 0 && (
                <div className="pt-2 text-label-sm font-label-sm text-outline italic">*Características constatadas de forma reiterada na bateria levam ao conceito desfavorável.</div>
              )}
            </div>
          </div>
        </section>

        {/* 2. Baterias */}
        <section>
          <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center font-bold text-label-sm font-label-sm">2</span>
              <h2 className="text-headline-md font-headline-md font-bold text-on-surface">Baterias de Testes Psicológicos Mapeadas</h2>
            </div>
            {baterias.length > 0 && (
              <span className="text-label-sm font-label-sm text-tertiary font-bold bg-tertiary-container/40 px-3 py-1 rounded-full">
                {baterias.filter((b) => b.realizado).length} de {baterias.length} realizadas
              </span>
            )}
          </div>
          {baterias.length === 0 ? (
            <div className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-8 text-center space-y-3`}>
              <span className="material-symbols-outlined text-4xl text-outline-variant">psychology</span>
              <p className="text-sm text-on-surface-variant">Nenhuma bateria cadastrada. Registre os testes que o edital prevê no formulário abaixo.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {baterias.map((b, i) => {
                const cor = CORES[i % 3];
                return (
                  <div key={b.id} className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 flex flex-col justify-between ${editandoId === b.id ? 'ring-2 ring-primary' : ''}`}>
                    <button type="button" onClick={() => editar(b)} className="text-left" title="Editar bateria">
                      <div className="flex items-center justify-between mb-4 gap-2">
                        {b.dimensao ? <span className={`px-2.5 py-1 rounded-full text-label-sm font-label-sm font-bold ${cor.tag}`}>{b.dimensao}</span> : <span />}
                        <span className={`material-symbols-outlined ${cor.texto}`}>{iconeBateria(b)}</span>
                      </div>
                      <h3 className="font-headline-md text-on-surface text-lg font-bold mb-2">{b.nome}</h3>
                      {b.descricao && <p className="text-label-sm font-label-sm text-on-surface-variant mb-4">{b.descricao}</p>}
                      {(b.criterio || b.recomendacao) && (
                        <div className="space-y-3 bg-surface-container-low p-3.5 rounded-2xl">
                          {b.criterio && (
                            <div>
                              <span className="text-label-sm font-label-sm text-outline block">Critério Mínimo:</span>
                              <span className="text-sm font-bold text-secondary">{b.criterio}</span>
                            </div>
                          )}
                          {b.recomendacao && (
                            <div>
                              <span className="text-label-sm font-label-sm text-outline block">Recomendações no Dia:</span>
                              <span className="text-sm text-on-surface-variant">{b.recomendacao}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </button>
                    <div className="mt-6 pt-3 border-t border-surface-container-high flex items-center justify-between text-label-sm font-label-sm">
                      <span className="text-outline">{b.instrumento || 'Instrumento'}</span>
                      <button type="button" onClick={() => alternarRealizado(b)} title="Alternar entre previsto e realizado" className={`font-bold flex items-center gap-1 ${b.realizado ? 'text-secondary' : cor.texto}`}>
                        <span className="material-symbols-outlined text-sm">{b.realizado ? 'task_alt' : 'schedule'}</span> {b.realizado ? 'Realizado' : 'Previsto'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Configuração */}
        <section ref={formRef} className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 md:p-8 scroll-mt-28`}>
          <div className="flex items-center gap-3 mb-6">
            <span className="w-8 h-8 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center font-bold text-label-sm font-label-sm shrink-0">3</span>
            <div>
              <h2 className="text-headline-md font-headline-md font-bold text-on-surface">Configuração de Parâmetros e Baterias do Edital</h2>
              <p className="text-label-sm font-label-sm text-outline">Cadastre ou ajuste o que a banca examinadora especificou{concurso?.orgao ? ` para o ${concurso.orgao}` : ''}</p>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap mb-5">
            {(['bateria', 'aptidao', 'contraindicacao'] as TipoPsicoItem[]).map((t) => (
              <button key={t} type="button" onClick={() => { if (!editandoId) setTipo(t); }} disabled={!!editandoId && tipo !== t} className={`px-4 py-2 rounded-full text-xs font-bold transition-colors disabled:opacity-40 ${tipo === t ? 'bg-secondary text-on-secondary' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}`}>
                {rotuloTipo[t]}
              </button>
            ))}
            {editandoId && <span className="text-xs text-primary font-bold self-center">Editando item</span>}
          </div>

          <form className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
            <div className={tipo === 'bateria' ? '' : 'md:col-span-1'}>
              <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">{tipo === 'bateria' ? 'Instrumento / Bateria de Teste' : tipo === 'aptidao' ? 'Aptidão Requerida' : 'Indicador de Contraindicação'}</label>
              <div className="relative">
                <input ref={nomeRef} value={form.nome} onChange={(e) => campo('nome', e.target.value)} className={`${CAMPO} pr-10`} placeholder={tipo === 'bateria' ? 'Ex: Palográfico, TEACO-FF...' : tipo === 'aptidao' ? 'Ex: Controle Emocional' : 'Ex: Impulsividade Elevada'} type="text" />
                <span className="material-symbols-outlined absolute right-3 top-3 text-outline text-lg">edit_note</span>
              </div>
            </div>
            {tipo === 'bateria' ? (
              <>
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">Dimensão Psicológica Avaliada</label>
                  <div className="relative">
                    <input value={form.dimensao} onChange={(e) => campo('dimensao', e.target.value)} className={`${CAMPO} pr-10`} placeholder="Ex: Atenção, Personalidade..." type="text" />
                    <span className="material-symbols-outlined absolute right-3 top-3 text-outline text-lg">psychology</span>
                  </div>
                </div>
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">Critério Mínimo / Percentil Esperado</label>
                  <div className="relative">
                    <input value={form.criterio} onChange={(e) => campo('criterio', e.target.value)} className={`${CAMPO} pr-10`} placeholder="Ex: Percentil >= 50" type="text" />
                    <span className="material-symbols-outlined absolute right-3 top-3 text-outline text-lg">stacked_bar_chart</span>
                  </div>
                </div>
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">Tipo de Instrumento</label>
                  <input list="tipos-instrumento" value={form.instrumento} onChange={(e) => campo('instrumento', e.target.value)} className={CAMPO} placeholder="Ex: Instrumento Psicométrico" type="text" />
                  <datalist id="tipos-instrumento">
                    <option value="Instrumento Expressivo" />
                    <option value="Instrumento Psicométrico" />
                    <option value="Instrumento Cognitivo" />
                    <option value="Entrevista" />
                  </datalist>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">O que avalia (opcional)</label>
                  <input value={form.descricao} onChange={(e) => campo('descricao', e.target.value)} className={CAMPO} placeholder="Ex: Atenção concentrada e dividida sob limite de tempo" type="text" />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">Recomendações no Dia / Pontos de Atenção (opcional)</label>
                  <input value={form.recomendacao} onChange={(e) => campo('recomendacao', e.target.value)} className={CAMPO} placeholder="Ex: Evitar cancelamentos errados, que descontam do escore" type="text" />
                </div>
              </>
            ) : (
              <div className="md:col-span-2">
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-2 font-bold">Descrição (opcional)</label>
                <input value={form.descricao} onChange={(e) => campo('descricao', e.target.value)} className={CAMPO} placeholder={tipo === 'aptidao' ? 'Ex: Tolerância à frustração e autodomínio' : 'Ex: Reações precipitadas sem ponderar consequências'} type="text" />
              </div>
            )}
            <div className="md:col-span-3 flex justify-end gap-3 pt-2 flex-wrap">
              {editandoId && (
                <button type="button" onClick={excluir} className="px-5 py-2.5 rounded-full text-error hover:bg-error-container/40 text-label-sm font-label-sm font-semibold mr-auto flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">delete</span> Excluir
                </button>
              )}
              <button type="button" onClick={() => limparForm()} className="px-5 py-2.5 rounded-full bg-surface-container-low text-on-surface-variant text-label-sm font-label-sm hover:bg-surface-container font-semibold transition-colors">
                {editandoId ? 'Cancelar Edição' : 'Limpar Campos'}
              </button>
              <button type="submit" disabled={!form.nome.trim() || salvando} className="px-6 py-2.5 rounded-full bg-primary hover:bg-on-primary-fixed-variant text-on-primary text-label-sm font-label-sm font-bold shadow-sm active:scale-95 transition-all disabled:opacity-50">
                {salvando ? 'Salvando...' : editandoId ? 'Salvar Alterações' : 'Salvar Parâmetro na Grade'}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-surface-container-high">
            {/* Recurso & devolutiva */}
            <div className="bg-surface-container-low p-6 rounded-[2rem] border border-surface-container-high flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 text-primary font-bold">
                    <span className="material-symbols-outlined text-xl">gavel</span>
                    <h3 className="text-body-lg font-body-lg">Recurso &amp; Entrevista Devolutiva</h3>
                  </div>
                  <button type="button" onClick={abrirRegras} className="text-xs font-bold text-primary hover:underline shrink-0">Editar</button>
                </div>
                {linhasRecurso.length === 0 ? (
                  <p className="text-sm text-on-surface-variant">Ainda não cadastrado. Registre o prazo para pedir a devolutiva, se é permitido assistente técnico e como protocolar o recurso — uma regra por linha.</p>
                ) : (
                  <ul className="space-y-2.5 text-sm text-on-surface">
                    {linhasRecurso.map((l, i) => {
                      const k = l.indexOf(':');
                      return (
                        <li key={i} className="flex items-start gap-2">
                          <span className="w-2 h-2 rounded-full bg-primary shrink-0 mt-1.5" />
                          <span>{k > 0 && k < 40 ? <><strong>{l.slice(0, k + 1)}</strong>{l.slice(k + 1)}</> : l}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
            {/* Dica (sem mascote) */}
            <div className="bg-primary-container/40 p-6 rounded-[2rem] border border-primary-container flex flex-col justify-between">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-sm">
                  <span className="material-symbols-outlined text-2xl">tips_and_updates</span>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-primary font-bold text-body-lg font-body-lg">Dica</span>
                    <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-xs font-bold">Importante</span>
                  </div>
                  <blockquote className="text-sm text-on-primary-container font-semibold italic leading-relaxed">
                    “A avaliação psicológica não se estuda com respostas decoradas, mas é crucial descansar bem na véspera e entender a dinâmica de cada teste.”
                  </blockquote>
                  <p className="text-label-sm font-label-sm text-on-surface-variant pt-1">
                    Responda com sinceridade e coerência: respostas “ensaiadas” costumam gerar inconsistências entre os instrumentos.
                  </p>
                </div>
              </div>
              {!Number.isNaN(dias) && dias > 0 && (
                <div className="mt-6 flex items-center justify-end">
                  <span className="text-label-sm font-label-sm text-primary font-bold">Faltam {dias} dias para a avaliação</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Modal: regras do edital */}
      {modalRegras && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalRegras(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Regras do edital — {nomeDaFase(fase)}</h3>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Caráter da fase</label>
              <select value={rCarater || ''} onChange={(e) => setRCarater((e.target.value || null) as EtapaConfig['carater'])} className={CAMPO}>
                <option value="">Não informado</option>
                <option value="eliminatorio">Eliminatório (Recomendado / Não Recomendado)</option>
                <option value="classificatorio">Classificatório</option>
                <option value="eliminatorio_classificatorio">Eliminatório e Classificatório</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Descrição da etapa no edital</label>
              <textarea value={rDescricao} onChange={(e) => setRDescricao(e.target.value)} rows={3} className={`${CAMPO} resize-none`} placeholder="O que o edital diz sobre esta avaliação" />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Regulação de aplicação</label>
              <input value={rRegulacao} onChange={(e) => setRRegulacao(e.target.value)} className={CAMPO} placeholder="Ex: Testes aprovados no SATEPSI (CFP)" />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Recurso e entrevista devolutiva (uma regra por linha)</label>
              <textarea value={rRecurso} onChange={(e) => setRRecurso(e.target.value)} rows={4} className={`${CAMPO} resize-none`} placeholder={'Prazo: 2 dias úteis para pedir a devolutiva\nAssistente técnico: psicólogo com CRP pode acompanhar'} />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalRegras(false)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={salvarRegras} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar regras'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
