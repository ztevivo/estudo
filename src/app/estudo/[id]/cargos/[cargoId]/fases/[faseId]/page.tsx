'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import { getFaseById, getCargoById, getConcursoById, getFases, contarQuestoesDaFase, getTentativasDoCargo, getTemasCotados, getTodasPraticasDaFase, getDiscursivaConfig, getFaseAnexos, getCronogramaTemas, updateFase, getPlanoAtivo } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Fase } from '@/types/estudo';
import { formatDate, diasEntreHojeE } from '@/lib/utils/format';
import { PlanoResumoCard } from '@/components/estudo/plano/PlanoResumoCard';

const SITUACAO_LABEL: Record<string, string> = {
  aguardando: 'Aguardando',
  fez_a_prova: 'Realizada',
  nao_fez: 'Não fez',
};

// Pedido em 17/set/2026: os atalhos mudam de acordo com o
// modelo de página da fase, não com a posição/ordem dela — assim o
// sistema sempre abre a tela certa, mesmo que a sequência de fases
// varie de concurso pra concurso.
function getAtalhos(modeloPagina: 'questoes' | 'discursiva_temas' | 'objetiva_e_discursiva' | 'taf' | 'psicologica' | 'exames_medicos' | 'investigacao_social' | 'titulos' | 'curso_formacao' | 'heteroidentificacao' | 'nomeacao_posse' | 'prova_pratica' | 'prazo_administrativo' | 'convocacao_resultado' | 'generico') {
  const editar = { sufixo: 'editar', icon: 'edit_note', label: 'Editar Dados', desc: 'Data, situação e notas', cor: 'bg-primary-container text-on-primary-container' };
  const anexos = { sufixo: 'anexos', icon: 'folder_open', label: 'Anexos', desc: 'Documentos em PDF', cor: 'bg-tertiary-container text-on-tertiary-container' };

  if (modeloPagina === 'discursiva_temas') {
    return [editar, { sufixo: 'temas-cotados', icon: 'edit_note', label: 'Temas Cotados', desc: 'Temas pra treinar redação', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'objetiva_e_discursiva') {
    // Prova com as duas partes no mesmo dia — pedido em
    // 18/set/2026 (concurso de Polícia Civil real com esse caso).
    // Mostra os DOIS atalhos especializados juntos, em vez de forçar
    // uma escolha de modelo único.
    return [
      editar,
      { sufixo: 'prova', icon: 'quiz', label: 'Estrutura da Objetiva', desc: 'Disciplinas e simulados', cor: 'bg-secondary-container text-on-secondary-container' },
      { sufixo: 'temas-cotados', icon: 'edit_note', label: 'Temas da Discursiva', desc: 'Temas pra treinar redação', cor: 'bg-primary-container text-on-primary-container' },
      anexos,
    ];
  }
  if (modeloPagina === 'taf') {
    return [editar, { sufixo: 'taf', icon: 'fitness_center', label: 'Configurar TAF', desc: 'Modalidades e índices', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'psicologica') {
    return [editar, { sufixo: 'psicologica', icon: 'psychology_alt', label: 'Avaliação Psicológica', desc: 'Perfil e parâmetros', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'exames_medicos') {
    return [editar, { sufixo: 'exames-medicos', icon: 'medical_information', label: 'Exames Médicos', desc: 'Checklist de laudos', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'investigacao_social') {
    return [editar, { sufixo: 'investigacao-social', icon: 'fact_check', label: 'Investigação Social', desc: 'Certidões e ficha', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'titulos') {
    return [editar, { sufixo: 'titulos', icon: 'workspace_premium', label: 'Prova de Títulos', desc: 'Diplomas e pontuação', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'curso_formacao') {
    return [editar, { sufixo: 'curso-formacao', icon: 'school', label: 'Curso de Formação', desc: 'Módulos e rendimento', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'heteroidentificacao') {
    return [editar, { sufixo: 'heteroidentificacao', icon: 'diversity_3', label: 'Heteroidentificação', desc: 'Convocação e parecer', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'nomeacao_posse') {
    return [editar, { sufixo: 'nomeacao-posse', icon: 'assignment_turned_in', label: 'Nomeação e Posse', desc: 'Dossiê de investidura', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'prova_pratica') {
    return [editar, { sufixo: 'prova-pratica', icon: 'sports_score', label: 'Prova Prática', desc: 'Barema e checklist', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'prazo_administrativo') {
    return [editar, { sufixo: 'prazo', icon: 'event_note', label: 'Ver Prazo', desc: 'Anotações e comprovante', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'convocacao_resultado') {
    return [editar, { sufixo: 'convocacao', icon: 'campaign', label: 'Convocação/Resultado', desc: 'Comunicado oficial', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
  }
  if (modeloPagina === 'generico') {
    return [editar, anexos];
  }
  // 'questoes' — tem página própria (Estrutura e Gestão da Prova).
  return [editar, { sufixo: 'prova', icon: 'quiz', label: 'Estrutura da Prova', desc: 'Disciplinas e simulados', cor: 'bg-secondary-container text-on-secondary-container' }, anexos];
}

type TomCard = 'indigo' | 'rose' | 'sky' | 'amber' | 'emerald';

// Classes completas (o Tailwind só gera o que aparece escrito por inteiro).
const TOM: Record<TomCard, { icone: string; hover: string; titulo: string; seta: string; etiqueta: string }> = {
  indigo: { icone: 'bg-indigo-50 border-indigo-100 text-indigo-600', hover: 'hover:border-indigo-300', titulo: 'group-hover:text-indigo-600', seta: 'group-hover:text-indigo-600', etiqueta: 'text-indigo-700 bg-indigo-50/80' },
  rose: { icone: 'bg-rose-50 border-rose-100 text-rose-500', hover: 'hover:border-rose-300', titulo: 'group-hover:text-rose-600', seta: 'group-hover:text-rose-600', etiqueta: 'text-rose-700 bg-rose-50/80' },
  sky: { icone: 'bg-sky-50 border-sky-100 text-sky-600', hover: 'hover:border-sky-300', titulo: 'group-hover:text-sky-600', seta: 'group-hover:text-sky-600', etiqueta: 'text-sky-700 bg-sky-50/80' },
  amber: { icone: 'bg-amber-50 border-amber-100 text-amber-600', hover: 'hover:border-amber-300', titulo: 'group-hover:text-amber-600', seta: 'group-hover:text-amber-600', etiqueta: 'text-amber-700 bg-amber-50/80' },
  emerald: { icone: 'bg-emerald-50 border-emerald-100 text-emerald-600', hover: 'hover:border-emerald-300', titulo: 'group-hover:text-emerald-600', seta: 'group-hover:text-emerald-600', etiqueta: 'text-emerald-700 bg-emerald-50/80' },
};

function tomDoAtalho(sufixo: string): TomCard {
  if (sufixo === 'prova') return 'indigo';
  if (sufixo === 'temas-cotados') return 'rose';
  if (sufixo === 'anexos') return 'sky';
  if (sufixo === 'editar') return 'amber';
  return 'emerald';
}

const DESCRICAO_LONGA: Record<string, string> = {
  prova: 'Disciplinas, pesos, critérios eliminatórios e simulados com correção.',
  'temas-cotados': 'Temas para treinar, regras do edital, correção por IA e caligrafia.',
  anexos: 'Documentos em PDF, cadernos de questões e espelhos de correção.',
  editar: 'Data, situação, notas de corte e ajustes da fase.',
};

type Metricas = {
  questoes: number | null;
  simulados: number | null;
  temasAceitos: number | null;
  temasPraticados: number | null;
  temRegrasDiscursiva: boolean;
  anexos: number | null;
  temDiscursiva: boolean;
  bancoIA: 'ativo' | 'pausado' | 'nao_configurado' | null;
  ultimaGeracaoIA: string | null;
  editalLidoEm: string | null;
};

/** "Hoje às 10:45", "Ontem às 08:10" ou "12/09/2026 às 14:00" (hora local). */
function quandoFoi(iso: string): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (mesmoDia(d, hoje)) return `Hoje às ${hora}`;
  if (mesmoDia(d, ontem)) return `Ontem às ${hora}`;
  return `${d.toLocaleDateString('pt-BR')} às ${hora}`;
}

export default function DetalheFasePage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<{ atual: number; total: number } | null>(null);
  const [metricas, setMetricas] = useState<Metricas | null>(null);
  const [loading, setLoading] = useState(true);
  const [editandoMeta, setEditandoMeta] = useState(false);
  const [planoFase, setPlanoFase] = useState<string | null>(null);
  const [metaTexto, setMetaTexto] = useState('');

  useEffect(() => {
    async function load() {
      const [f, cg, plano] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId), getPlanoAtivo(params.cargoId)]);
      setPlanoFase(plano ? `${plano.plano.metodo === 'ciclo' ? 'Ciclo de estudos' : plano.plano.metodo === 'grade' ? 'Grade semanal' : 'Cronograma por datas'} ativo` : null);
      setFase(f);
      setCargo(cg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (f) {
        const todasFases = await getFases(params.cargoId);
        const daMesmaCategoria = todasFases.filter((x) => x.categoria === f.categoria);
        const indice = daMesmaCategoria.findIndex((x) => x.id === f.id);
        if (indice >= 0) setPosicao({ atual: indice + 1, total: daMesmaCategoria.length });
      }
      setLoading(false);

      // Métricas dos cards (24/set/2026, redesign do hub): só números
      // reais, carregados depois para não atrasar a página.
      if (f) {
        const temObjetiva = f.modelo_pagina === 'questoes' || f.modelo_pagina === 'objetiva_e_discursiva';
        const temDiscursiva = f.modelo_pagina === 'discursiva_temas' || f.modelo_pagina === 'objetiva_e_discursiva';
        const [questoes, tentativas, temas, praticas, regras, anexos, crono] = await Promise.all([
          temObjetiva ? contarQuestoesDaFase(f.id) : Promise.resolve(null),
          temObjetiva ? getTentativasDoCargo(params.cargoId) : Promise.resolve(null),
          temDiscursiva ? getTemasCotados(f.id) : Promise.resolve(null),
          temDiscursiva ? getTodasPraticasDaFase(f.id) : Promise.resolve(null),
          temDiscursiva ? getDiscursivaConfig(f.id) : Promise.resolve(null),
          getFaseAnexos(f.id),
          temDiscursiva ? getCronogramaTemas(f.id) : Promise.resolve(null),
        ]);
        const aceitos = temas ? temas.filter((t) => t.aceito) : null;
        const idsPraticados = new Set((praticas || []).filter((p) => p.status === 'concluida').map((p) => p.tema_id));
        setMetricas({
          questoes,
          simulados: tentativas ? tentativas.filter((t) => t.fase_id === f.id && t.finalizado_em).length : null,
          temasAceitos: aceitos ? aceitos.length : null,
          temasPraticados: aceitos ? aceitos.filter((t) => idsPraticados.has(t.id)).length : null,
          temRegrasDiscursiva: !!regras,
          anexos: anexos.length,
          temDiscursiva,
          bancoIA: !temDiscursiva ? null : !crono ? 'nao_configurado' : crono.ativo ? 'ativo' : 'pausado',
          ultimaGeracaoIA: crono?.ultima_geracao_em || null,
          editalLidoEm: regras?.edital_lido_em || null,
        });
      }
    }
    load();
  }, [params.faseId, params.cargoId]);

  if (loading) {
    return <div className="pt-6 max-w-4xl mx-auto"><div className="animate-pulse h-80 bg-surface-container-high rounded-[28px]" /></div>;
  }

  if (!fase) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Fase não encontrada</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}`)}>Voltar</Button>
      </div>
    );
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}/fases/${fase.id}`;
  const jaTemResultado = fase.nota != null || fase.classificacao != null || !!fase.resultado_status;
  const diasFaltando = fase.data_fase && fase.situacao_usuario === 'aguardando' ? diasEntreHojeE(fase.data_fase) : NaN;

  // Ordem do novo hub: páginas especializadas primeiro, Anexos, e
  // Editar por último.
  const atalhos = getAtalhos(fase.modelo_pagina);
  const ordenados = [...atalhos.filter((a) => a.sufixo !== 'editar' && a.sufixo !== 'anexos'), ...atalhos.filter((a) => a.sufixo === 'anexos'), ...atalhos.filter((a) => a.sufixo === 'editar')];

  function etiquetas(sufixo: string): string[] {
    if (!metricas) return [];
    if (sufixo === 'prova') return [metricas.questoes != null ? `${metricas.questoes} questões` : null, metricas.simulados ? `${metricas.simulados} simulado(s)` : null].filter((x): x is string => !!x);
    if (sufixo === 'temas-cotados') return [metricas.temasAceitos != null ? `${metricas.temasAceitos} tema(s) cotado(s)` : null, metricas.temRegrasDiscursiva ? 'Regras do edital' : null].filter((x): x is string => !!x);
    if (sufixo === 'anexos') return metricas.anexos != null ? [metricas.anexos === 0 ? 'Nenhum arquivo' : `${metricas.anexos} arquivo(s)`] : [];
    if (sufixo === 'editar') return ['Situação e datas'];
    return [];
  }

  const situacaoTexto = fase.categoria === 'administrativa' && fase.situacao_usuario === 'nao_fez'
    ? 'Não se aplica'
    : fase.situacao_usuario === 'aguardando' && fase.categoria === 'prova' ? 'Aguardando aplicação' : SITUACAO_LABEL[fase.situacao_usuario];
  const situacaoCls = fase.situacao_usuario === 'fez_a_prova'
    ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
    : fase.situacao_usuario === 'nao_fez' ? 'bg-stone-100 border-stone-200 text-stone-600' : 'bg-rose-50 border-rose-100 text-rose-600';

  async function salvarMeta() {
    if (!fase) return;
    const n = parseInt(metaTexto, 10);
    try {
      setFase(await updateFase(fase.id, { meta_simulados: Number.isFinite(n) && n > 0 ? n : null }));
    } catch (err) {
      console.error('Erro salvando meta de simulados:', err);
      alert('Não deu pra salvar a meta agora.');
    }
    setEditandoMeta(false);
  }

  const percentualTemas = metricas && metricas.temasAceitos ? Math.round(((metricas.temasPraticados || 0) / metricas.temasAceitos) * 100) : 0;

  return (
    <div className="pt-6 pb-10 max-w-4xl mx-auto space-y-4">
      {/* Trilha + voltar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <TrilhaEstudo
          itens={[
            { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
            { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
            { label: fase.tipo_fase.replace(/_/g, ' ') },
          ]}
        />
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="group inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-white border border-stone-200 text-slate-600 hover:text-slate-900 hover:border-stone-300 shadow-sm text-xs font-semibold transition-all shrink-0">
          <span className="material-symbols-outlined text-sm text-stone-500 group-hover:-translate-x-0.5 transition-transform">arrow_back</span> Voltar ao Cargo
        </Link>
      </div>

      {/* Cartão principal do hub — redesign Stitch, 24/set/2026 */}
      <section className="relative overflow-hidden bg-white border border-stone-200/90 rounded-[28px] shadow-[0_12px_36px_-8px_rgba(120,110,100,0.08),0_4px_12px_-2px_rgba(120,110,100,0.03)] p-6 sm:p-9">
        <div className="absolute -right-20 -top-20 w-64 h-64 bg-indigo-50/50 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-64 h-64 bg-rose-50/40 rounded-full blur-3xl pointer-events-none" />

        <header className="relative z-10">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 mb-4">
            {posicao && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-100/90 border border-stone-200/60 text-stone-700 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-stone-400" /> {fase.categoria === 'prova' ? 'Prova' : 'Etapa'} {posicao.atual} de {posicao.total}
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${situacaoCls}`}>
              <span className="material-symbols-outlined text-sm">{fase.situacao_usuario === 'fez_a_prova' ? 'check_circle' : fase.situacao_usuario === 'nao_fez' ? 'block' : 'schedule'}</span>
              {situacaoTexto}
            </span>
            {fase.data_fase && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-50 border border-stone-200/80 text-slate-600 text-xs font-semibold">
                <span className="material-symbols-outlined text-sm text-slate-400">calendar_today</span>
                {formatDate(fase.data_fase)}
                {Number.isFinite(diasFaltando) && diasFaltando >= 0 && (
                  <>
                    <span className="text-stone-300">·</span>
                    <span className="text-indigo-600 font-bold">{diasFaltando === 0 ? 'É hoje' : diasFaltando === 1 ? 'Falta 1 dia' : `Faltam ${diasFaltando} dias`}</span>
                  </>
                )}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-[28px] font-extrabold text-slate-800 leading-tight tracking-tight font-headline first-letter:uppercase">{fase.tipo_fase.replace(/_/g, ' ')}</h1>
          {concurso && (
            <p className="mt-2 text-sm text-slate-500 font-medium flex flex-wrap items-center gap-x-2">
              <span>{concurso.nome}</span>
              {cargo && <><span className="text-stone-300 font-normal">•</span><span className="text-slate-700 font-semibold">{cargo.nome_cargo}</span></>}
            </p>
          )}

          {/* Preparação: dados reais + elementos do modelo ainda sem lógica (selo Prévia) */}
          <div className="mt-5 p-3.5 bg-stone-50/70 border border-stone-200/60 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
              {planoFase ? (
                <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/plano`} className="text-slate-600 font-medium hover:text-indigo-700">Plano de Estudos Vinculado: <strong className="text-slate-800 font-semibold">{planoFase}</strong></Link>
              ) : (
                <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/plano/configurar`} className="text-slate-600 font-medium hover:text-indigo-700">Sem plano de estudos — <strong className="text-indigo-700 font-semibold">criar agora</strong></Link>
              )}
            </div>
            <div className="flex items-center gap-4 flex-wrap">
              {metricas && metricas.simulados != null && (
                <span className="flex items-center gap-2 text-slate-500">
                  Simulados feitos:
                  {editandoMeta ? (
                    <span className="inline-flex items-center gap-1">
                      <b className="text-slate-700">{metricas.simulados}/</b>
                      <input value={metaTexto} onChange={(e) => setMetaTexto(e.target.value.replace(/[^0-9]/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') salvarMeta(); if (e.key === 'Escape') setEditandoMeta(false); }} autoFocus placeholder="meta" className="w-12 px-1.5 py-0.5 rounded-md border border-stone-300 text-xs text-slate-700" />
                      <button type="button" onClick={salvarMeta} className="material-symbols-outlined text-sm text-indigo-600" title="Salvar meta">check</button>
                    </span>
                  ) : fase.meta_simulados ? (
                    <>
                      <button type="button" onClick={() => { setMetaTexto(String(fase.meta_simulados)); setEditandoMeta(true); }} title="Alterar meta de simulados" className="font-bold text-slate-700 hover:text-indigo-600">{metricas.simulados}/{fase.meta_simulados}</button>
                      <span className="w-20 bg-stone-200 rounded-full h-2 overflow-hidden"><span className="block bg-indigo-600 h-2 rounded-full" style={{ width: `${Math.min(100, Math.round((metricas.simulados / fase.meta_simulados) * 100))}%` }} /></span>
                    </>
                  ) : (
                    <>
                      <b className="text-slate-700">{metricas.simulados}</b>
                      <button type="button" onClick={() => { setMetaTexto(''); setEditandoMeta(true); }} className="text-indigo-600 font-semibold hover:underline">definir meta</button>
                    </>
                  )}
                </span>
              )}
              {metricas && (metricas.temasAceitos ?? 0) > 0 && (
                <span className="flex items-center gap-2 text-slate-500">
                  Temas praticados: <b className="text-slate-700">{metricas.temasPraticados}/{metricas.temasAceitos}</b>
                  <span className="w-20 bg-stone-200 rounded-full h-2 overflow-hidden"><span className="block bg-indigo-600 h-2 rounded-full" style={{ width: `${percentualTemas}%` }} /></span>
                </span>
              )}
            </div>
          </div>

          {/* Plano de Estudos Ativo — card da tela 3 do Stitch (25/set/2026) */}
          {planoFase && <div className="mt-4"><PlanoResumoCard concursoId={params.id} cargoId={params.cargoId} /></div>}

          {/* Resultado — só se já tiver algo preenchido */}
          {jaTemResultado && (
            <div className="mt-4 p-3.5 bg-emerald-50/60 border border-emerald-100 rounded-2xl flex flex-wrap items-center gap-4 text-sm">
              <span className="material-symbols-outlined text-emerald-600">military_tech</span>
              {fase.nota != null && <span className="text-slate-600">Nota: <strong className="text-slate-800 text-base">{fase.nota}</strong></span>}
              {fase.classificacao != null && <span className="text-slate-600">Classificação: <strong className="text-slate-800">{fase.classificacao}º</strong></span>}
              {fase.resultado_status && <span className="text-slate-500">{fase.resultado_status}</span>}
            </div>
          )}
        </header>

        {/* Navegação em cards */}
        <div className="relative z-10 mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {ordenados.map((a) => {
            const tom = TOM[tomDoAtalho(a.sufixo)];
            const tags = etiquetas(a.sufixo);
            return (
              <Link
                key={a.sufixo}
                href={`${base}/${a.sufixo}`}
                className={`group p-4 sm:p-5 rounded-2xl bg-white border border-stone-200/80 ${tom.hover} shadow-sm hover:shadow-[0_20px_40px_-10px_rgba(100,90,80,0.12),0_6px_16px_-4px_rgba(100,90,80,0.05)] transition-all flex items-start gap-4`}
              >
                <div className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform ${tom.icone}`}>
                  <span className="material-symbols-outlined text-2xl">{a.sufixo === 'editar' ? 'tune' : a.sufixo === 'temas-cotados' ? 'history_edu' : a.icon}</span>
                </div>
                <div className="flex-grow min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`font-bold text-slate-800 transition-colors text-base ${tom.titulo}`}>{a.label}</h3>
                    <span className={`material-symbols-outlined text-base text-stone-400 group-hover:translate-x-1 transition-all ${tom.seta}`}>chevron_right</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{DESCRICAO_LONGA[a.sufixo] || a.desc}</p>
                  {(tags.length > 0 || a.sufixo === 'temas-cotados') && (
                    <div className="mt-3 flex items-center gap-2 flex-wrap">
                      {a.sufixo === 'temas-cotados' && metricas?.bancoIA && (
                        <span title={metricas.ultimaGeracaoIA ? `Última geração: ${quandoFoi(metricas.ultimaGeracaoIA)}` : 'A IA ainda não gerou temas'} className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md ${metricas.bancoIA === 'ativo' ? tom.etiqueta : 'text-stone-500 bg-stone-100'}`}>
                          {metricas.bancoIA === 'ativo' ? 'Banco IA ativo' : metricas.bancoIA === 'pausado' ? 'Banco IA pausado' : 'Banco IA não configurado'}
                        </span>
                      )}
                      {tags[0] && <span className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-md ${tom.etiqueta}`}>{tags[0]}</span>}
                      {tags.slice(1).map((t) => <span key={t} className="text-[11px] text-slate-400 font-medium">{t}</span>)}
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>

        <footer className="relative z-10 mt-8 pt-5 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          {concurso?.banca ? (
            <div className="flex items-center gap-2">
              <span className="text-slate-400 font-medium">Banca organizadora:</span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-stone-100 rounded-lg text-slate-800 font-bold">
                <span className="material-symbols-outlined text-sm text-stone-500">apartment</span> {concurso.banca}
              </span>
            </div>
          ) : <span />}
          {metricas?.temDiscursiva && (
            metricas.editalLidoEm ? (
              <div className="text-slate-400">Última sincronização do edital: <strong className="text-slate-600 font-semibold">{quandoFoi(metricas.editalLidoEm)}</strong></div>
            ) : (
              <Link href={`${base}/temas-cotados`} className="text-slate-400 hover:text-slate-600">Edital ainda não lido pela IA — <span className="text-indigo-600 font-semibold">Regras da Prova → Ler edital</span></Link>
            )
          )}
        </footer>
      </section>
    </div>
  );
}
