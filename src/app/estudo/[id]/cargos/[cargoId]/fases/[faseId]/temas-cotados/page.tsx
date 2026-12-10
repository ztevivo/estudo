'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById,
  getTemasCotados, createTemaCotado, updateTemaCotado, deleteTemaCotado,
  getPraticasTema, getTodasPraticasDaFase, createPraticaTema, updatePraticaTema,
  getCronogramaTemas, salvarCronogramaTemas,
  getRedacoesModeloDoTema,
  getCorrecaoIA, getCorrecaoMentor, createCorrecaoMentor, getAnaliseMentorIA,
  getCadernosCaligrafiaDaFase, createCadernoCaligrafia, deleteCadernoCaligrafia,
  getPraticasCaligrafia, createPraticaCaligrafia,
  getBancoTextosCaligrafia,
  getDiscursivaConfig, getItensDiscursiva, getUltimasCorrecoesIA,
} from '@/lib/supabase/estudo';
import { RegrasDiscursivaModal } from '@/components/estudo/RegrasDiscursivaModal';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import TextoQuestao from '@/components/estudo/TextoQuestao';
import type { Fase, Cargo, Concurso, TemaCotado, PraticaTema, CronogramaTemas, RedacaoModelo, CorrecaoIA, CorrecaoMentor, AnaliseMentorIA, CadernoCaligrafia, PraticaCaligrafia, TextoBancoCaligrafia, DiscursivaConfig, ItemDiscursiva } from '@/types/estudo';

const CATEGORIA_LABEL: Record<string, string> = {
  exercicio_letras: 'Exercício de Letras',
  pangrama: 'Pangrama',
  texto_famoso: 'Texto Famoso',
  citacao: 'Citação',
  trecho_literario: 'Trecho Literário',
};

/** Prova Discursiva (Temas Cotados) — pedido em 22 e
 *  23/set/2026. Combina o design do 1º mockup do Stitch (seção de
 *  IA de sugestão de temas, já real) com elementos visuais do 2º
 *  mockup (indicador circular de prontidão, grid de cards, busca) —
 *  e acrescenta 3 funções que apareciam fictícias no 2º mockup,
 *  agora tornadas reais: rascunho de prática, espelho da banca
 *  (referência anexada pelo usuário) e redação modelo (gerada por
 *  IA, sempre identificada como tal). */
export default function TemasCotadosPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [temas, setTemas] = useState<TemaCotado[]>([]);
  const [todasPraticas, setTodasPraticas] = useState<PraticaTema[]>([]);
  const [cronograma, setCronograma] = useState<CronogramaTemas | null>(null);
  const [regrasDiscursiva, setRegrasDiscursiva] = useState<DiscursivaConfig | null>(null);
  const [modalRegras, setModalRegras] = useState(false);
  const [itensProva, setItensProva] = useState<ItemDiscursiva[]>([]);
  const [correcoesPorPratica, setCorrecoesPorPratica] = useState<Record<string, CorrecaoIA>>({});
  const [loading, setLoading] = useState(true);
  const [temaExpandido, setTemaExpandido] = useState<string | null>(null);
  const [praticasPorTemaExpandido, setPraticasPorTemaExpandido] = useState<PraticaTema[]>([]);
  const [redacoesModeloExpandido, setRedacoesModeloExpandido] = useState<RedacaoModelo[]>([]);
  const [gerandoModelo, setGerandoModelo] = useState(false);

  const [busca, setBusca] = useState('');
  const [filtroArea, setFiltroArea] = useState('todas');
  const [filtroItem, setFiltroItem] = useState('todos');
  const [itemGeracao, setItemGeracao] = useState('');

  const [modalAddTema, setModalAddTema] = useState(false);
  const [modalRegPratica, setModalRegPratica] = useState<{ temaId: string; rascunho?: PraticaTema } | null>(null);
  const [modalCronograma, setModalCronograma] = useState(false);
  const [modalEspelho, setModalEspelho] = useState<TemaCotado | null>(null);
  const [gerandoTemas, setGerandoTemas] = useState(false);
  const [erroGeracao, setErroGeracao] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [f, cg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId)]);
    setFase(f);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    const [ts, praticas, crono, regras, itens] = await Promise.all([
      getTemasCotados(params.faseId),
      getTodasPraticasDaFase(params.faseId),
      getCronogramaTemas(params.faseId),
      getDiscursivaConfig(params.faseId),
      getItensDiscursiva(params.faseId),
    ]);
    setTemas(ts);
    setTodasPraticas(praticas);
    setCronograma(crono);
    setRegrasDiscursiva(regras);
    setItensProva(itens);
    setCorrecoesPorPratica(await getUltimasCorrecoesIA(praticas.map((p) => p.id)));
    setLoading(false);
  }, [params.faseId, params.cargoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const temasAceitos = useMemo(() => temas.filter((t) => t.aceito), [temas]);
  const temasPendentesIA = useMemo(() => temas.filter((t) => t.origem === 'ia' && !t.aceito), [temas]);
  const areas = useMemo(() => Array.from(new Set(temasAceitos.map((t) => t.area).filter((a): a is string => !!a))), [temasAceitos]);

  const temasFiltrados = useMemo(() => {
    return temasAceitos.filter((t) => {
      if (filtroArea !== 'todas' && t.area !== filtroArea) return false;
      if (filtroItem !== 'todos' && (filtroItem === 'sem' ? !!t.item_id : t.item_id !== filtroItem)) return false;
      if (busca.trim() && !t.titulo.toLowerCase().includes(busca.toLowerCase()) && !(t.area || '').toLowerCase().includes(busca.toLowerCase())) return false;
      return true;
    });
  }, [temasAceitos, filtroArea, filtroItem, busca]);

  function praticasDoTema(temaId: string) {
    return todasPraticas.filter((p) => p.tema_id === temaId && p.status === 'concluida');
  }
  function rascunhoDoTema(temaId: string) {
    return todasPraticas.find((p) => p.tema_id === temaId && p.status === 'rascunho') || null;
  }

  const totalRedacoes = todasPraticas.filter((p) => p.status === 'concluida').length;
  const notasValidas = todasPraticas.map((p) => p.nota_atribuida).filter((n): n is number => n != null);
  const mediaAutoavaliacao = notasValidas.length > 0 ? notasValidas.reduce((a, b) => a + b, 0) / notasValidas.length : null;
  const temposValidos = todasPraticas.map((p) => p.tempo_gasto_minutos).filter((n): n is number => n != null);
  const tempoMedio = temposValidos.length > 0 ? Math.round(temposValidos.reduce((a, b) => a + b, 0) / temposValidos.length) : null;

  // Indicador de Preparação — 24/set/2026: passa a ser pela NOTA das
  // correções com regras do edital (média das 5 mais recentes, em % da
  // nota máxima). Sem nenhuma correção ainda, mostra a cobertura antiga
  // (% de temas praticados) e avisa que é provisório.
  const temasComPratica = temasAceitos.filter((t) => praticasDoTema(t.id).length > 0).length;
  const percentualCobertura = temasAceitos.length > 0 ? Math.round((temasComPratica / temasAceitos.length) * 100) : 0;
  const praticasOrdenadas = [...todasPraticas].sort((a, b) => b.data_pratica.localeCompare(a.data_pratica));
  const notasIA = praticasOrdenadas
    .map((p) => correcoesPorPratica[p.id])
    .filter((c): c is CorrecaoIA => !!c && c.regras_aplicadas === true && c.nota_estimada != null && !!c.nota_maxima)
    .map((c) => ({ pct: (c.nota_estimada! / c.nota_maxima!) * 100, aprovado: c.aprovado }));
  const ultimas = notasIA.slice(0, 5);
  const mediaNotaPct = ultimas.length > 0 ? Math.round(ultimas.reduce((a, n) => a + n.pct, 0) / ultimas.length) : null;
  const anteriores = notasIA.slice(3, 6);
  const tendencia = notasIA.length >= 4 && anteriores.length > 0
    ? Math.round(notasIA.slice(0, 3).reduce((a, n) => a + n.pct, 0) / Math.min(3, notasIA.length) - anteriores.reduce((a, n) => a + n.pct, 0) / anteriores.length)
    : null;
  const notaMaxRegra = regrasDiscursiva?.nota_maxima ?? null;
  const minimoPct = regrasDiscursiva?.nota_minima != null
    ? (regrasDiscursiva.nota_minima_tipo === 'percentual' ? regrasDiscursiva.nota_minima : notaMaxRegra ? (regrasDiscursiva.nota_minima / notaMaxRegra) * 100 : null)
    : null;
  const percentualPreparacao = mediaNotaPct ?? percentualCobertura;

  // Nota da prova completa (vários itens): última correção de cada item.
  const provaCompleta = (() => {
    if (itensProva.length < 2) return null;
    const porItem = itensProva.map((item) => {
      const temasDoItem = new Set(temasAceitos.filter((t) => t.item_id === item.id).map((t) => t.id));
      const c = praticasOrdenadas.filter((p) => temasDoItem.has(p.tema_id)).map((p) => correcoesPorPratica[p.id]).find((x) => x && x.regras_aplicadas && x.nota_estimada != null);
      return { item, nota: c?.nota_estimada ?? null, max: c?.nota_maxima ?? item.nota_maxima ?? null };
    });
    const faltando = porItem.filter((x) => x.nota == null).map((x) => x.item.titulo);
    if (faltando.length > 0) return { faltando, total: null as number | null, max: null as number | null };
    const media = regrasDiscursiva?.formula_nota === 'media_itens';
    const total = media ? porItem.reduce((a, x) => a + x.nota!, 0) / porItem.length : porItem.reduce((a, x) => a + x.nota!, 0);
    const max = media ? (porItem[0].max ?? null) : porItem.every((x) => x.max != null) ? porItem.reduce((a, x) => a + x.max!, 0) : null;
    return { faltando: [] as string[], total: Math.round(total * 10) / 10, max };
  })();

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  async function toggleExpandir(temaId: string) {
    if (temaExpandido === temaId) { setTemaExpandido(null); return; }
    setTemaExpandido(temaId);
    const [praticas, modelos] = await Promise.all([getPraticasTema(temaId), getRedacoesModeloDoTema(temaId)]);
    setPraticasPorTemaExpandido(praticas);
    setRedacoesModeloExpandido(modelos);
  }

  async function handleAceitarTemaIA(tema: TemaCotado) {
    await updateTemaCotado(tema.id, { aceito: true });
    await carregar();
  }
  async function handleDescartarTemaIA(tema: TemaCotado) {
    await deleteTemaCotado(tema.id);
    await carregar();
  }
  async function handleExcluirTema(tema: TemaCotado) {
    if (!confirm(`Excluir o tema "${tema.titulo}"? As práticas registradas nele também somem.`)) return;
    await deleteTemaCotado(tema.id);
    await carregar();
  }

  async function handleGerarTemas() {
    setGerandoTemas(true);
    setErroGeracao(null);
    try {
      const resp = await fetch('/api/estudo/gerar-temas-discursiva', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faseId: params.faseId, itemId: itemGeracao || null }),
      });
      const json = await resp.json();
      if (!json.ok) { setErroGeracao(json.motivo || 'Não deu pra gerar temas agora.'); return; }
      await carregar();
      setModalCronograma(false);
      if (json.aviso) alert(json.aviso);
    } catch (err) {
      console.error('Erro gerando temas com IA:', err);
      setErroGeracao('Não deu pra conectar com a IA agora. Tenta de novo em instantes.');
    } finally {
      setGerandoTemas(false);
    }
  }

  async function handleGerarRedacaoModelo(temaId: string) {
    setGerandoModelo(true);
    try {
      const resp = await fetch('/api/estudo/gerar-redacao-modelo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temaId }),
      });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra gerar a redação modelo agora.'); return; }
      setRedacoesModeloExpandido(await getRedacoesModeloDoTema(temaId));
    } catch (err) {
      console.error('Erro gerando redação modelo:', err);
      alert('Não deu pra conectar com a IA agora.');
    } finally {
      setGerandoModelo(false);
    }
  }

  return (
    <div className="pt-6 pb-16 space-y-6">
      <div className="space-y-3">
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1.5 text-xs text-on-surface-variant">
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-xs text-outline-variant">chevron_right</span>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="material-symbols-outlined text-xs text-outline-variant">chevron_right</span>
          <span className="text-primary font-bold bg-primary-fixed/40 px-2 py-0.5 rounded-full">{fase?.tipo_fase.replace(/_/g, ' ') || 'Prova Discursiva'}</span>
        </nav>
        <div className="flex items-center gap-2 flex-wrap">
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-low text-on-surface-variant text-xs font-bold hover:bg-surface-container transition-all">
            <span className="material-symbols-outlined text-sm">arrow_back</span> Voltar à Fase
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-on-surface-variant text-xs font-bold hover:bg-surface-container-low transition-all">
            <span className="material-symbols-outlined text-sm">edit_note</span> Editar Dados / Anexos
          </Link>
          <button type="button" onClick={() => setModalRegras(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold shadow-sm">
            <span className="material-symbols-outlined text-sm">gavel</span> Regras da Prova
          </button>
          <button type="button" onClick={() => setModalCronograma(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-primary-fixed to-tertiary-fixed text-on-primary-fixed text-xs font-bold shadow-sm">
            <span className="material-symbols-outlined text-sm">auto_awesome</span> Sugestões com IA
          </button>
          <button type="button" onClick={() => setModalAddTema(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm">
            <span className="material-symbols-outlined text-sm">add</span> Adicionar Tema Cotado
          </button>
        </div>
      </div>

      {/* Bento: info da fase + Indicador de Preparação (gauge) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-surface-container-lowest rounded-2xl p-6 md:p-8 border border-outline-variant/30 estudo-shadow space-y-4">
          <h1 className="text-xl md:text-2xl font-headline font-bold text-on-surface tracking-tight">{fase?.tipo_fase.replace(/_/g, ' ') || 'Temas Cotados e Prática de Redação'}</h1>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/20">
              <span className="text-xs text-outline block mb-0.5">Banca</span>
              <span className="font-bold text-on-surface flex items-center gap-1"><span className="material-symbols-outlined text-lg text-primary">apartment</span> {concurso?.banca || '—'}</span>
            </div>
            <div className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant/20">
              <span className="text-xs text-outline block mb-0.5">Data da Fase</span>
              <span className="font-bold text-on-surface flex items-center gap-1"><span className="material-symbols-outlined text-lg text-secondary">calendar_today</span> {fase?.data_fase ? formatDate(fase.data_fase) : 'Sem data'}</span>
            </div>
            <div className="bg-primary-fixed/20 p-3.5 rounded-xl border border-primary-container col-span-2 sm:col-span-1">
              <span className="text-xs text-primary font-bold block mb-0.5">Redações</span>
              <span className="font-bold text-primary flex items-center gap-1"><span className="material-symbols-outlined text-lg">assignment_turned_in</span> {totalRedacoes} em {temasAceitos.length} tema(s)</span>
            </div>
          </div>
        </div>

        {/* Indicador de Preparação — gauge circular real */}
        <div className="lg:col-span-4 bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/30 estudo-shadow flex flex-col items-center justify-center gap-2">
          <span className="text-xs uppercase tracking-wide text-outline font-bold">Indicador de Preparação</span>
          <div className="relative w-28 h-28">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
              <path className="text-surface-container" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeWidth="3.5" />
              <path className="text-primary transition-all duration-700" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="currentColor" strokeDasharray={`${percentualPreparacao}, 100`} strokeLinecap="round" strokeWidth="3.5" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-headline font-bold text-primary leading-none">{percentualPreparacao}%</span>
            </div>
          </div>
          {mediaNotaPct != null ? (
            <>
              <p className="text-xs text-on-surface text-center font-bold">Nota média{notaMaxRegra ? `: ${Math.round((mediaNotaPct / 100) * notaMaxRegra)}/${notaMaxRegra}` : ''} <span className="font-normal text-on-surface-variant">(últimas {ultimas.length})</span></p>
              <div className="flex items-center gap-2 text-[11px] flex-wrap justify-center">
                {minimoPct != null && <span className={`px-2 py-0.5 rounded-full font-bold ${mediaNotaPct >= minimoPct ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>{mediaNotaPct >= minimoPct ? 'Acima do mínimo' : 'Abaixo do mínimo'}</span>}
                {tendencia != null && <span className={`font-bold ${tendencia >= 0 ? 'text-secondary' : 'text-error'}`}>{tendencia >= 0 ? '▲' : '▼'} {Math.abs(tendencia)} pts</span>}
              </div>
              <p className="text-[11px] text-outline text-center">{temasComPratica} de {temasAceitos.length} temas praticados</p>
            </>
          ) : (
            <>
              <p className="text-xs text-on-surface-variant text-center">{temasComPratica} de {temasAceitos.length} temas praticados</p>
              <p className="text-[11px] text-outline text-center">Passa a medir pela nota depois da 1ª correção com as regras do edital.</p>
            </>
          )}
          {provaCompleta && (
            <p className="text-[11px] text-center mt-1 bg-surface-container-low rounded-lg px-2 py-1">
              {provaCompleta.total != null
                ? <>Prova completa estimada: <strong>{provaCompleta.total}{provaCompleta.max ? `/${provaCompleta.max}` : ''}</strong></>
                : <>Prova completa: falta corrigir {provaCompleta.faltando.join(', ')}</>}
            </p>
          )}
        </div>
      </section>

      {/* Regras do edital — 23/set/2026 */}
      {regrasDiscursiva ? (
        <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 estudo-shadow space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wide text-secondary font-bold flex items-center gap-1"><span className="material-symbols-outlined text-sm">gavel</span> Regras do Edital</span>
            <button type="button" onClick={() => setModalRegras(true)} className="text-xs text-secondary font-bold hover:underline">Editar</button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {regrasDiscursiva.tipo_texto && <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-bold">{regrasDiscursiva.tipo_texto}</span>}
            {(regrasDiscursiva.linhas_min != null || regrasDiscursiva.linhas_max != null) && <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-bold">{regrasDiscursiva.linhas_min ?? '—'}–{regrasDiscursiva.linhas_max ?? '—'} linhas</span>}
            {regrasDiscursiva.nota_minima != null && <span className="px-2.5 py-1 rounded-full bg-error-container/40 text-on-surface font-bold">Mínimo {regrasDiscursiva.nota_minima}{regrasDiscursiva.nota_minima_tipo === 'percentual' ? '%' : ''}{regrasDiscursiva.nota_maxima != null ? ` de ${regrasDiscursiva.nota_maxima}` : ''}</span>}
            {regrasDiscursiva.barreira_posicao_max != null && <span className="px-2.5 py-1 rounded-full bg-tertiary-fixed/40 text-on-surface font-bold">Corrigem até o {regrasDiscursiva.barreira_posicao_max}º</span>}
            {itensProva.length > 0 && <span className="px-2.5 py-1 rounded-full bg-secondary-fixed/40 text-on-surface font-bold">{itensProva.length} itens: {itensProva.map((i) => i.titulo).join(' · ')}</span>}
            {regrasDiscursiva.tempo_compartilhado && <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface font-bold">Tempo dividido com a objetiva</span>}
          </div>
        </section>
      ) : (
        <section className="bg-tertiary-fixed/20 rounded-2xl p-4 border border-tertiary-fixed-dim/40 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-on-surface-variant flex-1 min-w-[200px]"><strong className="text-on-surface">Cadastre as regras do edital</strong> (linhas, critérios, nota mínima, o que zera) para a correção por IA dar nota e dizer se você passaria neste concurso.</p>
          <button type="button" onClick={() => setModalRegras(true)} className="text-xs px-4 py-2 rounded-full bg-secondary text-on-secondary font-bold">Cadastrar Regras</button>
        </section>
      )}

      {(fase?.nota != null || fase?.classificacao != null || fase?.resultado_status) && (
        <section className="bg-surface-container-lowest rounded-2xl p-6 border-l-4 border-l-secondary estudo-shadow">
          <div className="flex items-start gap-3 flex-wrap">
            <div className="w-11 h-11 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-2xl">emoji_events</span>
            </div>
            <div className="flex-1 min-w-[200px]">
              <span className="text-xs uppercase tracking-wide text-secondary font-bold">Resultado Real da Prova</span>
              <div className="flex flex-wrap items-baseline gap-3 mt-1">
                {fase.nota != null && <span className="text-on-surface-variant">Nota: <strong className="text-xl text-primary">{fase.nota}</strong></span>}
                {fase.classificacao != null && <span className="text-on-surface-variant">Classificação: <strong className="text-lg text-secondary">{fase.classificacao}º</strong></span>}
              </div>
              {fase.resultado_status && <p className="text-sm text-on-surface-variant mt-2 bg-surface-container-low p-2.5 rounded-lg italic">&quot;{fase.resultado_status}&quot;</p>}
            </div>
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-2xl border-t-2 border-t-primary estudo-shadow">
          <span className="text-xs uppercase font-bold text-on-surface-variant flex items-center justify-between">Temas Cadastrados <span className="material-symbols-outlined text-lg text-primary">topic</span></span>
          <p className="text-3xl font-headline font-bold text-on-surface mt-2">{temasAceitos.length}</p>
        </div>
        <div className="bg-surface-container-lowest p-5 rounded-2xl border-t-2 border-t-secondary estudo-shadow">
          <span className="text-xs uppercase font-bold text-on-surface-variant flex items-center justify-between">Redações Escritas <span className="material-symbols-outlined text-lg text-secondary">history_edu</span></span>
          <p className="text-3xl font-headline font-bold text-secondary mt-2">{totalRedacoes}</p>
        </div>
        <div className="bg-surface-container-lowest p-5 rounded-2xl border-t-2 border-t-tertiary estudo-shadow">
          <span className="text-xs uppercase font-bold text-on-surface-variant flex items-center justify-between">Autoavaliação Média <span className="material-symbols-outlined text-lg text-tertiary">stars</span></span>
          <p className="text-3xl font-headline font-bold text-tertiary mt-2">{mediaAutoavaliacao != null ? mediaAutoavaliacao.toFixed(1) : '—'}</p>
        </div>
        <div className="bg-surface-container-lowest p-5 rounded-2xl border-t-2 border-t-primary-container estudo-shadow">
          <span className="text-xs uppercase font-bold text-on-surface-variant flex items-center justify-between">Tempo Médio <span className="material-symbols-outlined text-lg text-primary">timer</span></span>
          <p className="text-3xl font-headline font-bold text-primary mt-2">{tempoMedio != null ? `${tempoMedio}min` : '—'}</p>
        </div>
      </section>

      {temasPendentesIA.length > 0 && (
        <section className="bg-gradient-to-br from-tertiary-fixed/20 via-surface-container-lowest to-primary-fixed/10 rounded-2xl p-6 border-2 border-primary-container space-y-4">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-xl">auto_awesome</span>
            <h2 className="font-bold text-on-surface">Temas Sugeridos por IA</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold">{temasPendentesIA.length} pendente(s)</span>
          </div>
          <div className="space-y-3">
            {temasPendentesIA.map((tema) => (
              <div key={tema.id} className="bg-surface-container-lowest rounded-xl p-4 border-2 border-primary-fixed space-y-2.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-primary-fixed to-tertiary-fixed text-on-primary-fixed text-xs font-bold">Sugerido por IA</span>
                  {tema.margem_seguranca && <span className="px-2.5 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container text-xs font-bold">Margem de Segurança</span>}
                  {tema.area && <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold uppercase">{tema.area}</span>}
                  {tema.item_id && <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/40 text-on-surface text-xs font-bold">{itensProva.find((i) => i.id === tema.item_id)?.titulo || 'Item'}</span>}
                </div>
                <h3 className="font-bold text-on-surface">{tema.titulo}</h3>
                {tema.enunciado && <EnunciadoTema texto={tema.enunciado} />}
                {tema.contexto_ia && (
                  <p className="text-sm text-on-surface-variant bg-surface-container-low p-3 rounded-lg border-l-4 border-l-primary">
                    <strong className="text-primary">Contexto da IA:</strong> {tema.contexto_ia}
                  </p>
                )}
                {tema.fontes_ia && tema.fontes_ia.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {tema.fontes_ia.map((f, i) => (
                      <a key={i} href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container text-secondary text-xs font-medium border border-outline-variant/20">
                        <span className="material-symbols-outlined text-xs">open_in_new</span> {f.titulo}
                      </a>
                    ))}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => handleDescartarTemaIA(tema)} className="px-4 py-1.5 rounded-full bg-surface-container text-on-surface-variant hover:bg-error-container hover:text-on-error-container text-xs font-bold transition-all">Descartar</button>
                  <button type="button" onClick={() => handleAceitarTemaIA(tema)} className="px-4 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold">Aceitar Tema</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Busca e filtro por área */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/20 estudo-shadow space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline">search</span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar tema, disciplina ou tese..." className="w-full pl-10 pr-4 py-2.5 bg-surface-container-low rounded-full text-sm focus:ring-2 focus:ring-primary outline-none transition-all" />
          </div>
          {areas.length > 0 && (
            <div className="relative">
              <select value={filtroArea} onChange={(e) => setFiltroArea(e.target.value)} className="pl-4 pr-9 py-2.5 bg-surface-container-low rounded-full text-sm appearance-none cursor-pointer focus:ring-2 focus:ring-primary outline-none">
                <option value="todas">Área: Todas</option>
                {areas.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <span className="material-symbols-outlined absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline text-lg">arrow_drop_down</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-surface-container text-xs">
          <span className="text-on-surface-variant mr-1">Filtros rápidos:</span>
          <button type="button" onClick={() => { setBusca(''); setFiltroArea('todas'); }} className={`px-3 py-1 rounded-full font-bold transition-colors ${!busca && filtroArea === 'todas' ? 'bg-primary text-on-primary' : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant'}`}>Todos ({temasAceitos.length})</button>
          {itensProva.length > 0 && (
            <select value={filtroItem} onChange={(e) => setFiltroItem(e.target.value)} className="px-3 py-1 rounded-full bg-secondary-fixed/40 text-on-surface font-bold">
              <option value="todos">Todos os itens</option>
              {itensProva.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
              <option value="sem">Sem item</option>
            </select>
          )}
          {areas.map((a) => (
            <button key={a} type="button" onClick={() => setFiltroArea(a)} className={`px-3 py-1 rounded-full font-medium transition-colors ${filtroArea === a ? 'bg-primary text-on-primary font-bold' : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant'}`}>{a}</button>
          ))}
        </div>
      </section>

      {/* Temas Mapeados — grid de cards */}
      <section className="space-y-3">
        <h2 className="font-bold text-sm text-on-surface">Temas Mapeados para Treinamento {busca || filtroArea !== 'todas' ? `(${temasFiltrados.length} de ${temasAceitos.length})` : ''}</h2>
        {temasFiltrados.length === 0 ? (
          <div className="bg-surface-container-low rounded-2xl p-6 border border-dashed border-outline-variant/50 text-center">
            <p className="text-on-surface-variant text-sm">{temasAceitos.length === 0 ? 'Nenhum tema cadastrado ainda.' : 'Nenhum tema bate com esse filtro.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {temasFiltrados.map((tema) => {
              const praticasTema = praticasDoTema(tema.id);
              const rascunho = rascunhoDoTema(tema.id);
              const notasTema = praticasTema.map((p) => p.nota_atribuida).filter((n): n is number => n != null);
              const mediaTema = notasTema.length > 0 ? notasTema.reduce((a, b) => a + b, 0) / notasTema.length : null;
              const ultima = praticasTema[0];
              const expandido = temaExpandido === tema.id;
              const semPratica = praticasTema.length === 0 && !rascunho;
              return (
                <div className={`bg-surface-container-lowest rounded-2xl p-6 estudo-shadow flex flex-col transition-all duration-200 hover:-translate-y-0.5 ${expandido ? 'lg:col-span-3 md:col-span-2' : ''} ${semPratica ? 'border-2 border-primary-container hover:border-primary' : 'border border-outline-variant/20 hover:border-outline-variant'}`} key={tema.id}>
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    {semPratica ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-container text-primary text-xs font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" /> A praticar
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold">
                        <span className="material-symbols-outlined text-sm" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span> Praticado
                      </span>
                    )}
                    {tema.area && <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant text-xs font-bold uppercase">{tema.area}</span>}
                    {tema.item_id && <span className="px-2.5 py-1 rounded-full bg-secondary-fixed/40 text-on-surface text-xs font-bold">{itensProva.find((i) => i.id === tema.item_id)?.titulo || 'Item'}</span>}
                    {tema.origem === 'ia' && <span className="px-2.5 py-1 rounded-full bg-primary-fixed/60 text-on-primary-fixed-variant text-xs font-bold">IA</span>}
                    {rascunho && <span className="px-2.5 py-1 rounded-full bg-tertiary-fixed text-on-tertiary-container text-xs font-bold flex items-center gap-1"><span className="material-symbols-outlined text-sm">pending</span> Rascunho</span>}
                  </div>
                  <h3 className="font-headline font-bold text-on-surface text-lg leading-snug mb-2 flex-1">{tema.titulo}</h3>
                  {tema.enunciado && <div className="mb-3"><EnunciadoTema texto={tema.enunciado} /></div>}
                  {tema.observacao && (
                    <p className="text-sm text-on-surface-variant bg-surface-container-low p-3 rounded-lg border border-outline-variant/10 mb-3">
                      &quot;{tema.observacao}&quot;
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs">
                    <span className="inline-flex items-center gap-1 font-bold text-primary">
                      <span className="material-symbols-outlined text-sm">fact_check</span> {praticasTema.length} prática(s)
                    </span>
                    <div className="flex items-center gap-2">
                      {mediaTema != null && <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-tertiary-fixed/50 text-on-tertiary-container font-bold"><span className="material-symbols-outlined text-sm">grade</span> {mediaTema.toFixed(1)}</span>}
                      {(tema.espelho_url || tema.espelho_texto) && <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-fixed text-on-secondary-fixed font-bold"><span className="material-symbols-outlined text-sm">menu_book</span> Espelho</span>}
                    </div>
                  </div>
                  {ultima && <p className="text-xs text-outline -mt-2 mb-3">Última prática: {formatDate(ultima.data_pratica)}</p>}

                  <div className="space-y-2 mt-auto pt-4 border-t border-outline-variant/15">
                    <button
                      type="button"
                      onClick={() => setModalRegPratica(rascunho ? { temaId: tema.id, rascunho } : { temaId: tema.id })}
                      className="w-full py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm hover:opacity-90 active:scale-95 transition-all"
                    >
                      <span className="material-symbols-outlined text-base">edit_note</span> {rascunho ? 'Continuar Rascunho' : 'Praticar Redação Agora'}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setModalEspelho(tema)} className="py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-xs font-bold flex items-center justify-center gap-1 transition-colors">
                        <span className="material-symbols-outlined text-sm">menu_book</span> Espelho
                      </button>
                      <button type="button" onClick={() => toggleExpandir(tema.id)} className="py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-primary text-xs font-bold flex items-center justify-center gap-1 transition-colors">
                        <span className="material-symbols-outlined text-sm">{expandido ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}</span> {expandido ? 'Ocultar' : 'Detalhes'}
                      </button>
                    </div>
                    <button type="button" onClick={() => handleExcluirTema(tema)} className="w-full py-1 text-xs text-outline hover:text-error transition-all">Excluir tema</button>
                  </div>

                  {expandido && (
                    <div className="mt-4 pt-4 border-t border-outline-variant/15 space-y-4">
                      {(tema.espelho_url || tema.espelho_texto) && (
                        <div className="bg-secondary-fixed/20 p-3 rounded-lg border border-secondary-fixed-dim/40">
                          <span className="text-xs font-bold text-secondary block mb-1">Espelho da Banca (anexado por você)</span>
                          {tema.espelho_texto && <p className="text-xs text-on-surface-variant whitespace-pre-wrap">{tema.espelho_texto}</p>}
                          {tema.espelho_url && <a href={tema.espelho_url} target="_blank" rel="noreferrer" className="text-xs text-secondary underline">Ver arquivo anexado</a>}
                        </div>
                      )}

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-on-surface uppercase">Redação Modelo (IA)</span>
                          <button type="button" onClick={() => handleGerarRedacaoModelo(tema.id)} disabled={gerandoModelo} className="text-xs text-primary font-bold flex items-center gap-1 disabled:opacity-50">
                            <span className="material-symbols-outlined text-sm">auto_awesome</span> {gerandoModelo ? 'Gerando...' : 'Gerar Nova'}
                          </button>
                        </div>
                        <p className="text-[10px] text-outline mb-1.5">Sugestão da IA pra referência de estrutura — não é gabarito oficial.</p>
                        {redacoesModeloExpandido.length === 0 ? (
                          <p className="text-xs text-on-surface-variant italic">Nenhuma gerada ainda.</p>
                        ) : (
                          <div className="bg-primary-fixed/10 p-3 rounded-lg max-h-48 overflow-y-auto">
                            <p className="text-xs text-on-surface-variant whitespace-pre-wrap">{redacoesModeloExpandido[0].texto}</p>
                          </div>
                        )}
                      </div>

                      {praticasPorTemaExpandido.length > 0 && (
                        <div>
                          <span className="text-xs font-bold text-on-surface uppercase block mb-1.5">Histórico de Práticas</span>
                          <div className="space-y-3">
                            {praticasPorTemaExpandido.map((p, idx) => (
                              <PraticaExpandida key={p.id} pratica={p} faseId={params.faseId} temRegras={!!regrasDiscursiva} abrirInicial={idx === 0} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Banco de Textos Avulso — Grupo C, pedido em
          23/set/2026: pra treinar caligrafia mesmo sem ter uma
          redação corrigida ainda, com textos que também dão pra
          aproveitar a leitura. Recurso global, alimentado pela IA
          periodicamente (sob demanda por enquanto). */}
      <BancoTextosSecao faseId={params.faseId} temas={temasAceitos} eixos={cronograma?.temas_edital || []} />

      {modalAddTema && (
        <ModalAddTema faseId={params.faseId} eixosEdital={cronograma?.temas_edital || []} itensProva={itensProva} onClose={() => setModalAddTema(false)} onSalvo={async () => { setModalAddTema(false); await carregar(); }} />
      )}

      {modalRegPratica && (
        <ModalRegistrarPratica
          temaId={modalRegPratica.temaId}
          rascunho={modalRegPratica.rascunho}
          temaNome={temasAceitos.find((t) => t.id === modalRegPratica.temaId)?.titulo || ''}
          regras={regrasDiscursiva}
          itemTema={itensProva.find((i) => i.id === temasAceitos.find((t) => t.id === modalRegPratica.temaId)?.item_id) || null}
          onClose={() => setModalRegPratica(null)}
          onSalvo={async () => { setModalRegPratica(null); await carregar(); }}
        />
      )}

      {modalEspelho && (
        <ModalEspelho tema={modalEspelho} onClose={() => setModalEspelho(null)} onSalvo={async () => { setModalEspelho(null); await carregar(); }} />
      )}

      {modalRegras && (
        <RegrasDiscursivaModal faseId={params.faseId} onClose={() => setModalRegras(false)} onSalvo={carregar} />
      )}

      {modalCronograma && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalCronograma(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg flex items-center gap-2"><span className="material-symbols-outlined text-primary">auto_awesome</span> Configurar Cronograma de Temas</h3>
            <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <label className="text-sm font-bold text-on-surface block">Temas por semana</label>
                <span className="text-xs text-outline">Quantos temas a IA sugere de cada vez</span>
              </div>
              <input
                type="number"
                min={1}
                defaultValue={cronograma?.quantidade_por_semana ?? 3}
                onBlur={(e) => salvarCronogramaTemas(params.faseId, { quantidade_por_semana: parseInt(e.target.value, 10) || 3 }).then(carregar)}
                className="w-16 bg-surface-container-lowest border border-outline-variant/40 rounded-lg px-2 py-1.5 text-center text-sm"
              />
            </div>
            <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between gap-3">
              <div>
                <label className="text-sm font-bold text-on-surface block">Incluir margem de segurança</label>
                <span className="text-xs text-outline">Até 2 temas extras de assuntos emergentes</span>
              </div>
              <input
                type="checkbox"
                defaultChecked={cronograma?.margem_seguranca_ativa ?? true}
                onChange={(e) => salvarCronogramaTemas(params.faseId, { margem_seguranca_ativa: e.target.checked }).then(carregar)}
                className="w-5 h-5"
              />
            </div>
            <div className="bg-secondary-fixed/20 p-4 rounded-xl border border-secondary-fixed-dim/40">
              <label className="text-xs font-bold text-secondary block mb-1">Temas listados pelo próprio edital (se houver)</label>
              <p className="text-[11px] text-on-surface-variant mb-1.5">Alguns editais separam os temas da discursiva do conteúdo programático (ex: &quot;Atualidades em Segurança Pública&quot;, &quot;Gestão de Crises&quot;). Se o seu edital fizer isso, liste um por linha aqui — a IA busca com base nessa lista em vez do conteúdo programático genérico.</p>
              <textarea
                defaultValue={cronograma?.temas_edital?.join('\n') || ''}
                onBlur={(e) => salvarCronogramaTemas(params.faseId, { temas_edital: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) }).then(carregar)}
                rows={3}
                placeholder={'Ex:\nAtualidades em Segurança Pública\nGestão de Crises e Comando de Incidentes'}
                className="w-full bg-surface-container-lowest rounded-lg px-3 py-2 text-sm resize-none"
              />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Indicação adicional de foco (opcional)</label>
              <textarea
                defaultValue={cronograma?.indicacao_manual_tema || ''}
                onBlur={(e) => salvarCronogramaTemas(params.faseId, { indicacao_manual_tema: e.target.value || null }).then(carregar)}
                rows={2}
                placeholder="Ex: focar em atuação das forças de segurança na faixa de fronteira..."
                className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none"
              />
            </div>
            {itensProva.length > 0 && (
              <div className="bg-surface-container-low p-4 rounded-xl">
                <label className="text-sm font-bold text-on-surface block mb-1">Gerar para qual parte da prova?</label>
                <span className="text-xs text-outline block mb-2">Cada item usa as próprias regras e assuntos. Questões e casos vêm com enunciado e quesitos.</span>
                <select value={itemGeracao} onChange={(e) => setItemGeracao(e.target.value)} className="w-full bg-surface-container-lowest rounded-lg px-3 py-2 text-sm">
                  <option value="">Prova inteira (regras gerais)</option>
                  {itensProva.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
                </select>
              </div>
            )}
            {erroGeracao && <p className="text-xs text-error bg-error-container/30 p-2.5 rounded-lg">{erroGeracao}</p>}
            <button type="button" onClick={handleGerarTemas} disabled={gerandoTemas} className="w-full py-3 rounded-full bg-primary text-on-primary text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
              <span className="material-symbols-outlined text-lg">auto_awesome</span> {gerandoTemas ? 'Buscando na internet...' : 'Gerar Temas Agora'}
            </button>
            <button type="button" onClick={() => setModalCronograma(false)} className="w-full py-2 rounded-full bg-surface-container text-on-surface text-sm font-bold">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Enunciado/proposta do tema, recolhido por padrão — 24/set/2026. */
function EnunciadoTema({ texto }: { texto: string }) {
  return (
    <details className="bg-surface-container-low rounded-lg border border-outline-variant/15 text-sm">
      <summary className="cursor-pointer px-3 py-2 text-xs font-bold text-secondary flex items-center gap-1"><span className="material-symbols-outlined text-sm">description</span> Ver proposta / enunciado</summary>
      <TextoQuestao texto={texto} className="px-3 pb-3 text-on-surface-variant" />
    </details>
  );
}

function ModalAddTema({ faseId, eixosEdital, itensProva, onClose, onSalvo }: { faseId: string; eixosEdital: string[]; itensProva: ItemDiscursiva[]; onClose: () => void; onSalvo: () => void }) {
  const [titulo, setTitulo] = useState('');
  const [area, setArea] = useState('');
  const [observacao, setObservacao] = useState('');
  const [itemId, setItemId] = useState('');
  const [enunciado, setEnunciado] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function handleSalvar() {
    if (!titulo.trim()) return;
    setSalvando(true);
    try {
      await createTemaCotado({ fase_id: faseId, titulo: titulo.trim(), area: area.trim() || null, observacao: observacao.trim() || null, item_id: itemId || null, enunciado: enunciado.trim() || null });
      onSalvo();
    } catch (err) {
      console.error('Erro salvando tema cotado:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">Adicionar Tema Cotado</h3>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Título do tema *</label>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex: Gestão de crises e polícia de proximidade" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" autoFocus />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">{eixosEdital.length > 0 ? 'Eixo do edital (opcional)' : 'Área/disciplina (opcional)'}</label>
          <input value={area} onChange={(e) => setArea(e.target.value)} list={eixosEdital.length > 0 ? 'eixos-edital-discursiva' : undefined} placeholder={eixosEdital.length > 0 ? 'Escolha um eixo ou digite' : 'Ex: Segurança Pública'} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
          {eixosEdital.length > 0 && (
            <datalist id="eixos-edital-discursiva">
              {eixosEdital.map((e) => <option key={e} value={e} />)}
            </datalist>
          )}
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Observação/justificativa (opcional)</label>
          <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} rows={3} placeholder="Por que esse tema tem chance?" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
        </div>
        {itensProva.length > 0 && (
          <div>
            <label className="text-xs text-on-surface-variant block mb-1">Item da prova</label>
            <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm">
              <option value="">Prova inteira / não sei</option>
              {itensProva.map((i) => <option key={i.id} value={i.id}>{i.titulo}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Enunciado, caso ou textos de apoio (opcional)</label>
          <textarea value={enunciado} onChange={(e) => setEnunciado(e.target.value)} rows={3} placeholder="Cole a proposta como a banca apresenta: comando, situação-problema, quesitos, textos motivadores..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-y" />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={handleSalvar} disabled={!titulo.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar Tema Cotado'}
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalRegistrarPratica({ temaId, temaNome, rascunho, regras, itemTema, onClose, onSalvo }: { temaId: string; temaNome: string; rascunho?: PraticaTema; regras: DiscursivaConfig | null; itemTema: ItemDiscursiva | null; onClose: () => void; onSalvo: () => void }) {
  const [dataPratica, setDataPratica] = useState(rascunho?.data_pratica || hojeISOLocal());
  const [tempoGasto, setTempoGasto] = useState(rascunho?.tempo_gasto_minutos != null ? String(rascunho.tempo_gasto_minutos) : '');
  const [nota, setNota] = useState(rascunho?.nota_atribuida != null ? String(rascunho.nota_atribuida) : '');
  const [observacoes, setObservacoes] = useState(rascunho?.observacoes || '');
  const [textoRedacao, setTextoRedacao] = useState(rascunho?.texto_redacao || '');
  const [linhasFolha, setLinhasFolha] = useState(rascunho?.linhas_folha != null ? String(rascunho.linhas_folha) : '');
  const [fotosFolha, setFotosFolha] = useState<string[]>(rascunho?.fotos_folha || []);
  const [legibilidade, setLegibilidade] = useState<string | null>(rascunho?.legibilidade_folha || null);
  const [ilegiveis, setIlegiveis] = useState<number | null>(rascunho?.palavras_ilegiveis ?? null);
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [avisoTranscricao, setAvisoTranscricao] = useState<string | null>(null);

  async function handleFotosFolha(arquivos: FileList | null) {
    if (!arquivos || arquivos.length === 0) return;
    setTranscrevendo(true);
    setAvisoTranscricao(null);
    try {
      const urls: string[] = [];
      for (const arq of Array.from(arquivos).slice(0, 3)) urls.push(await uploadEstudoArquivo(arq, 'redacoes-manuscritas'));
      const resp = await fetch('/api/estudo/transcrever-redacao-foto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fotos: urls }) });
      const json = await resp.json();
      if (!json.ok) { setAvisoTranscricao(json.motivo || 'Não deu pra ler a foto agora.'); return; }
      setFotosFolha(urls);
      setTextoRedacao(json.texto);
      if (json.linhas) setLinhasFolha(String(json.linhas));
      setLegibilidade(json.legibilidade);
      setIlegiveis(json.palavrasIlegiveis ?? null);
      setAvisoTranscricao(`Transcrito da foto — confira o texto antes de salvar.${json.legibilidade ? ` Legibilidade: ${json.legibilidade}.` : ''}${json.palavrasIlegiveis ? ` ${json.palavrasIlegiveis} palavra(s) ilegível(is) marcadas como [ilegível].` : ''}${json.observacoes ? ` ${json.observacoes}` : ''}`);
    } catch (err) {
      console.error('Erro transcrevendo a foto da redação:', err);
      setAvisoTranscricao('Não deu pra enviar a foto agora.');
    } finally {
      setTranscrevendo(false);
    }
  }
  const escalaNota = itemTema?.nota_maxima ?? regras?.nota_maxima ?? 10;
  const linhasMin = itemTema?.linhas_min ?? regras?.linhas_min ?? null;
  const linhasMax = itemTema?.linhas_max ?? regras?.linhas_max ?? null;
  const [salvando, setSalvando] = useState(false);

  async function handleSalvar(status: 'rascunho' | 'concluida') {
    setSalvando(true);
    try {
      const payload = {
        data_pratica: dataPratica,
        tempo_gasto_minutos: tempoGasto ? parseInt(tempoGasto, 10) : null,
        nota_atribuida: nota ? parseFloat(nota.replace(',', '.')) : null,
        observacoes: observacoes.trim() || null,
        texto_redacao: textoRedacao.trim() || null,
        linhas_folha: linhasFolha ? parseInt(linhasFolha, 10) : null,
        fotos_folha: fotosFolha.length > 0 ? fotosFolha : null,
        legibilidade_folha: legibilidade,
        palavras_ilegiveis: ilegiveis,
        status,
      };
      if (rascunho) await updatePraticaTema(rascunho.id, payload);
      else await createPraticaTema({ tema_id: temaId, ...payload });
      onSalvo();
    } catch (err) {
      console.error('Erro registrando prática:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">{rascunho ? 'Continuar Rascunho' : 'Registrar Prática de Redação'}</h3>
        <p className="text-xs text-on-surface-variant -mt-2">{temaNome}</p>
        <div className="grid grid-cols-3 gap-3">
          <div><label className="text-xs text-on-surface-variant block mb-1">Data</label><input type="date" value={dataPratica} onChange={(e) => setDataPratica(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-2 py-2 text-sm" /></div>
          <div><label className="text-xs text-on-surface-variant block mb-1">Tempo (min)</label><input value={tempoGasto} onChange={(e) => setTempoGasto(e.target.value.replace(/[^0-9]/g, ''))} placeholder="50" className="w-full bg-surface-container-low rounded-lg px-2 py-2 text-sm" /></div>
          <div><label className="text-xs text-on-surface-variant block mb-1">Nota (0-{escalaNota})</label><input value={nota} onChange={(e) => setNota(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder={escalaNota === 10 ? '8.5' : String(Math.round(escalaNota * 0.75))} className="w-full bg-surface-container-low rounded-lg px-2 py-2 text-sm" /></div>
        </div>
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-xs text-on-surface-variant">Texto da redação (opcional, pra correção por IA depois)</label>
            <label className={`text-xs font-bold flex items-center gap-1 cursor-pointer ${transcrevendo ? 'text-outline' : 'text-secondary hover:underline'}`}>
              <span className="material-symbols-outlined text-sm">{transcrevendo ? 'hourglass_top' : 'photo_camera'}</span>
              {transcrevendo ? 'Lendo a foto...' : 'Enviar foto da folha'}
              <input type="file" accept="image/*" multiple disabled={transcrevendo} className="hidden" onChange={(e) => handleFotosFolha(e.target.files)} />
            </label>
          </div>
          {avisoTranscricao && <p className="text-[11px] text-on-surface-variant bg-tertiary-fixed/30 rounded-lg px-2.5 py-1.5 mb-1.5">{avisoTranscricao}</p>}
          <textarea value={textoRedacao} onChange={(e) => setTextoRedacao(e.target.value)} rows={6} placeholder="Cole ou digite o texto que você escreveu..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
        </div>
        <div className="flex items-center gap-3 bg-surface-container-low p-3 rounded-lg">
          <div className="flex-1">
            <label className="text-xs font-bold text-on-surface block">Linhas na folha</label>
            <span className="text-[11px] text-outline">Quantas linhas o texto ocupou escrito à mão{linhasMin != null || linhasMax != null ? ` — o edital exige ${linhasMin ?? '—'} a ${linhasMax ?? '—'}` : ''}</span>
          </div>
          <input value={linhasFolha} onChange={(e) => setLinhasFolha(e.target.value.replace(/[^0-9]/g, ''))} placeholder="—" className="w-16 bg-surface-container-lowest rounded-lg px-2 py-1.5 text-center text-sm" />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Pontos fortes e oportunidades de melhoria</label>
          <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} placeholder="Ex: argumentação boa, mas faltou tempo pra revisar..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={() => handleSalvar('rascunho')} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-tertiary-container text-on-tertiary-container text-sm font-bold disabled:opacity-50">
            Salvar Rascunho
          </button>
          <button type="button" onClick={() => handleSalvar('concluida')} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-secondary text-on-secondary text-sm font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Concluir'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Cada prática, expandida com as 2 camadas de correção — pedido por
 *  o dono em 23/set/2026, design aprovado a partir do mockup do
 *  Stitch (Grupo B). Nível 1 (IA sobre o texto do aluno) e Nível 2
 *  (correção do mentor + opinião da IA sobre ela), sempre buscando
 *  os dados reais já salvos e só chamando a IA quando o usuário
 *  pedir explicitamente. */
function PraticaExpandida({ pratica, faseId, temRegras, abrirInicial = false }: { pratica: PraticaTema; faseId: string; temRegras: boolean; abrirInicial?: boolean }) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => { if (abrirInicial) setAberto(true); }, [abrirInicial]);
  const [correcaoIA, setCorrecaoIA] = useState<CorrecaoIA | null>(null);
  const [correcaoMentor, setCorrecaoMentor] = useState<CorrecaoMentor | null>(null);
  const [analiseMentorIA, setAnaliseMentorIA] = useState<AnaliseMentorIA | null>(null);
  const [cadernos, setCadernos] = useState<CadernoCaligrafia[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [corrigindoNivel1, setCorrigindoNivel1] = useState(false);
  const [modalMentorAberto, setModalMentorAberto] = useState(false);
  const [analisandoNivel2, setAnalisandoNivel2] = useState(false);
  const [gerandoCaderno, setGerandoCaderno] = useState(false);
  const [estiloCaderno, setEstiloCaderno] = useState<'forma' | 'cursiva'>('forma');
  const [treinosCaderno, setTreinosCaderno] = useState<Record<string, boolean>>({ cobrir_folha: true, copiar_folha: false, simulado: false, aquecimento: false });

  async function carregarTudo() {
    const [cIA, cMentor, todosCadernos] = await Promise.all([getCorrecaoIA(pratica.id), getCorrecaoMentor(pratica.id), getCadernosCaligrafiaDaFase(faseId)]);
    setCorrecaoIA(cIA);
    setCorrecaoMentor(cMentor);
    setCadernos(todosCadernos.filter((c) => c.pratica_id === pratica.id));
    if (cMentor) setAnaliseMentorIA(await getAnaliseMentorIA(cMentor.id));
    setCarregado(true);
  }

  async function abrir() {
    setAberto((v) => !v);
    if (!carregado) await carregarTudo();
  }

  // Restaurado em 25/set/2026 (tinha sumido da tela no set24-v12). Agora
  // gera os treinos na folha com a SUA redação revisada pela norma-padrão,
  // no estilo de letra escolhido, um PDF por treino.
  async function handleGerarCaderno() {
    if (!pratica.texto_redacao) return;
    setGerandoCaderno(true);
    try {
      const resp = await fetch('/api/estudo/gerar-redacao-treino-caligrafia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faseId, praticaId: pratica.id, estilo: estiloCaderno, treinos: Object.keys(treinosCaderno).filter((k) => treinosCaderno[k]) }),
      });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra gerar os treinos agora.'); if (!json.cadernos?.length) return; }
      setCadernos((atual) => [...(json.cadernos || []), ...atual]);
      if (json.aviso) alert(json.aviso);
    } catch (err) {
      console.error('Erro gerando caderno de caligrafia:', err);
      alert('Não deu pra conectar agora.');
    } finally {
      setGerandoCaderno(false);
    }
  }

  async function handleCorrigirNivel1() {
    setCorrigindoNivel1(true);
    try {
      const resp = await fetch('/api/estudo/corrigir-redacao-ia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ praticaId: pratica.id }),
      });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra corrigir agora.'); return; }
      setCorrecaoIA(json.correcao);
    } catch (err) {
      console.error('Erro corrigindo redação com IA:', err);
      alert('Não deu pra conectar com a IA agora.');
    } finally {
      setCorrigindoNivel1(false);
    }
  }

  async function handleAnalisarNivel2(mentorId: string) {
    setAnalisandoNivel2(true);
    try {
      const resp = await fetch('/api/estudo/analisar-correcao-mentor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correcaoMentorId: mentorId }),
      });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra analisar agora.'); return; }
      setAnaliseMentorIA(json.analise);
    } catch (err) {
      console.error('Erro analisando correção do mentor:', err);
      alert('Não deu pra conectar com a IA agora.');
    } finally {
      setAnalisandoNivel2(false);
    }
  }

  return (
    <div className="bg-surface-container-low p-3 rounded-lg">
      <button type="button" onClick={abrir} className="w-full flex items-center justify-between gap-2 text-left">
        <div className="flex items-center gap-2 flex-wrap text-sm">
          <span className="font-bold text-on-surface">{formatDate(pratica.data_pratica)}</span>
          {pratica.status === 'rascunho' && <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-container text-xs font-bold">Rascunho</span>}
          {pratica.tempo_gasto_minutos != null && <span className="text-on-surface-variant">· {pratica.tempo_gasto_minutos} min</span>}
          {pratica.nota_atribuida != null && <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold">Nota: {pratica.nota_atribuida}</span>}
        </div>
        <span className="material-symbols-outlined text-outline text-lg shrink-0">{aberto ? 'unfold_less' : 'unfold_more'}</span>
      </button>
      {pratica.observacoes && <p className="text-xs text-on-surface-variant italic mt-1">&quot;{pratica.observacoes}&quot;</p>}

      {aberto && (
        <div className="mt-3 pt-3 border-t border-outline-variant/15 space-y-3">
          <EtapasCorrecao temTexto={!!pratica.texto_redacao} temIA={!!correcaoIA} temMentor={!!correcaoMentor} temComparacao={!!analiseMentorIA?.correcao_ia_id} />
          {pratica.texto_redacao && (
            <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/15">
              <span className="text-xs font-bold text-outline uppercase block mb-1">Texto da Redação</span>
              <p className="text-xs text-on-surface-variant whitespace-pre-wrap max-h-32 overflow-y-auto">{pratica.texto_redacao}</p>
            </div>
          )}

          {/* Correção Nível 1 — IA sobre o texto do aluno */}
          <div className="bg-primary-fixed/10 p-3 rounded-lg border border-primary-container space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-primary flex items-center gap-1"><span className="material-symbols-outlined text-sm">auto_awesome</span> Correção por IA (Nível 1)</span>
              {!correcaoIA && pratica.texto_redacao && (
                <button type="button" onClick={handleCorrigirNivel1} disabled={corrigindoNivel1} className="text-xs px-3 py-1 rounded-full bg-primary text-on-primary font-bold disabled:opacity-50">
                  {corrigindoNivel1 ? 'Corrigindo...' : 'Corrigir com IA'}
                </button>
              )}
              {correcaoIA && !correcaoIA.regras_aplicadas && temRegras && pratica.texto_redacao && (
                <button type="button" onClick={handleCorrigirNivel1} disabled={corrigindoNivel1} className="text-xs px-3 py-1 rounded-full bg-primary text-on-primary font-bold disabled:opacity-50">
                  {corrigindoNivel1 ? 'Corrigindo...' : 'Corrigir de novo com as regras do edital'}
                </button>
              )}
            </div>
            {!pratica.texto_redacao && <p className="text-xs text-outline italic">Sem texto de redação cadastrado — não dá pra corrigir.</p>}
            {correcaoIA && (
              <div className="space-y-2">
                {correcaoIA.regras_aplicadas && <ResultadoEdital correcao={correcaoIA} />}
                {correcaoIA.opiniao_geral && <p className="text-xs text-on-surface bg-surface-container-lowest p-2.5 rounded-lg">&quot;{correcaoIA.opiniao_geral}&quot;</p>}
                {correcaoIA.erros_identificados && correcaoIA.erros_identificados.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[11px] uppercase font-bold text-outline">Erros Identificados ({correcaoIA.erros_identificados.length})</span>
                    {correcaoIA.erros_identificados.map((e, i) => (
                      <div key={i} className="bg-surface-container-lowest p-2 rounded-lg text-xs">
                        <span className="px-1.5 py-0.5 rounded bg-primary-container text-on-primary-container font-bold text-[10px] uppercase">{e.tipo}</span>
                        <p className="text-on-surface-variant italic mt-1">Trecho: &quot;{e.trecho}&quot;</p>
                        <p className="text-on-surface-variant mt-0.5">{e.explicacao}</p>
                      </div>
                    ))}
                  </div>
                )}
                {correcaoIA.assuntos_revisao && correcaoIA.assuntos_revisao.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {correcaoIA.assuntos_revisao.map((a, i) => <span key={i} className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface text-[11px] font-bold">{a}</span>)}
                  </div>
                )}
                {correcaoIA.links_sugeridos && correcaoIA.links_sugeridos.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] uppercase font-bold text-outline flex items-center gap-1"><span className="material-symbols-outlined text-xs">search</span> Sugestões de busca (sem links prontos)</span>
                    {correcaoIA.links_sugeridos.map((l, i) => (
                      <div key={i} className="bg-surface-container-lowest p-2 rounded-lg text-xs text-on-surface-variant flex items-center gap-1.5"><span className="material-symbols-outlined text-xs text-outline">search</span> Pesquisar: {l.titulo}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Etapas 3 e 4 — correção do mentor e IA conferindo o mentor (refeito 24/set/2026) */}
          <div className="bg-secondary-fixed/10 p-3 rounded-lg border border-secondary-fixed-dim/40 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-secondary flex items-center gap-1"><span className="material-symbols-outlined text-sm">compare_arrows</span> Correção do mentor</span>
              {!correcaoMentor && (
                <button type="button" onClick={() => setModalMentorAberto(true)} className="text-xs px-3 py-1 rounded-full bg-secondary text-on-secondary font-bold flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">upload</span> Enviar correção do mentor
                </button>
              )}
            </div>
            {!correcaoMentor && <p className="text-[11px] text-on-surface-variant">Depois que a IA corrigir sozinha (etapa 2), envie aqui a correção do seu mentor: arquivo, a nota dele e o que ele destacou.</p>}
            {correcaoMentor && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs flex-wrap">
                  <span className="font-bold text-on-surface">{correcaoMentor.tipo_orientacao || 'Orientação'}</span>
                  {correcaoMentor.nota_mentor != null && <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-bold">Nota do mentor: {correcaoMentor.nota_mentor}</span>}
                  {correcaoMentor.anexo_url && <a href={correcaoMentor.anexo_url} target="_blank" rel="noreferrer" className="text-secondary underline">Ver correção</a>}
                </div>
                {correcaoMentor.observacoes_mentor && <p className="text-xs text-on-surface-variant italic">&quot;{correcaoMentor.observacoes_mentor}&quot;</p>}
                {(!analiseMentorIA || !analiseMentorIA.correcao_ia_id) && (
                  correcaoIA ? (
                    <button type="button" onClick={() => handleAnalisarNivel2(correcaoMentor.id)} disabled={analisandoNivel2} className="text-xs px-3 py-1.5 rounded-full bg-secondary text-on-secondary font-bold disabled:opacity-50 flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">fact_check</span> {analisandoNivel2 ? 'Comparando...' : 'IA confere o mentor'}
                    </button>
                  ) : (
                    <p className="text-[11px] text-on-surface-variant bg-surface-container-lowest p-2 rounded-lg">Para comparar, primeiro peça a <strong>correção da IA</strong> acima (etapa 2). A IA precisa corrigir sozinha antes de ver o mentor.</p>
                  )
                )}
                {analiseMentorIA && <ResultadoComparacaoMentor a={analiseMentorIA} onRefazer={analiseMentorIA.correcao_ia_id ? () => handleAnalisarNivel2(correcaoMentor.id) : undefined} refazendo={analisandoNivel2} />}
              </div>
            )}
          </div>

          {/* Treino de caligrafia com a própria redação — restaurado 25/set/2026 */}
          <div className="bg-tertiary-fixed/10 p-3 rounded-lg border border-tertiary-container space-y-2">
            <span className="text-xs font-bold text-tertiary flex items-center gap-1"><span className="material-symbols-outlined text-sm">draw</span> Caligrafia com esta redação</span>
            {!pratica.texto_redacao ? (
              <p className="text-xs text-outline italic">Sem texto da redação — envie a foto da folha ou o texto para gerar os treinos.</p>
            ) : (
              <>
                <p className="text-[11px] text-on-surface-variant">A IA corrige só a norma-padrão da sua redação (mantém suas ideias e estrutura) e monta os treinos na folha da prova.</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                  {(['forma', 'cursiva'] as const).map((e) => (
                    <button key={e} type="button" onClick={() => setEstiloCaderno(e)} className={`px-2.5 py-0.5 rounded-full font-bold border ${estiloCaderno === e ? 'border-tertiary text-tertiary bg-tertiary-fixed/30' : 'border-outline-variant/40 text-on-surface-variant'}`}>{e === 'forma' ? 'De forma' : 'Cursiva'}</button>
                  ))}
                  {(['cobrir_folha', 'copiar_folha', 'simulado', 'aquecimento'] as const).map((t) => (
                    <label key={t} className="flex items-center gap-1 text-on-surface">
                      <input type="checkbox" checked={!!treinosCaderno[t]} onChange={(e) => setTreinosCaderno((atual) => ({ ...atual, [t]: e.target.checked }))} className="w-3.5 h-3.5" /> {TREINO_LABEL[t]}
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={handleGerarCaderno} disabled={gerandoCaderno || Object.values(treinosCaderno).every((v) => !v)} className="text-xs px-3 py-1 rounded-full bg-tertiary text-on-tertiary font-bold disabled:opacity-50 flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">auto_awesome</span> {gerandoCaderno ? 'Preparando...' : `Gerar ${Object.values(treinosCaderno).filter(Boolean).length} treino(s)`}
                  </button>
                </div>
              </>
            )}
            {cadernos.map((c) => <CadernoCard key={c.id} caderno={c} onExcluido={() => setCadernos((atual) => atual.filter((x) => x.id !== c.id))} />)}
          </div>
        </div>
      )}

      {modalMentorAberto && (
        <ModalSubirCorrecaoMentor
          praticaId={pratica.id}
          onClose={() => setModalMentorAberto(false)}
          onSalvo={async (nova) => { setCorrecaoMentor(nova); setModalMentorAberto(false); }}
        />
      )}
    </div>
  );
}

/** Um caderno de caligrafia gerado — mostra o PDF, permite subir
 *  foto praticada e ver a análise da IA sobre cada prática. */
/** Resultado da correção com as regras do edital — 23/set/2026. Nota e
 *  veredito calculados no servidor; pesos supostos sempre avisados. */
function ResultadoEdital({ correcao }: { correcao: CorrecaoIA }) {
  const zerou = (correcao.zeradores_detectados || []).some((z) => z.efeito !== 'desconta');
  return (
    <div className="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/20 space-y-2.5">
      {correcao.nota_estimada != null && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <span className="text-[11px] uppercase font-bold text-outline block">Nota estimada</span>
            <span className="text-xl font-headline font-bold text-primary">{correcao.nota_estimada}{correcao.nota_maxima != null ? <span className="text-sm text-outline font-bold"> / {correcao.nota_maxima}</span> : null}</span>
          </div>
          {correcao.aprovado != null && (
            <span className={`px-3 py-1 rounded-full text-xs font-bold ${correcao.aprovado ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
              {correcao.aprovado ? 'Passaria na nota mínima' : zerou ? 'Nota zero pelo edital' : 'Abaixo da nota mínima'}
            </span>
          )}
        </div>
      )}
      {correcao.pesos_supostos && <p className="text-[11px] text-on-surface-variant bg-tertiary-fixed/30 p-2 rounded-lg">O edital não define o peso de cada critério — a nota usa pesos iguais (ou os que você supôs). Use como tendência, não como nota oficial.</p>}
      {correcao.zeradores_detectados && correcao.zeradores_detectados.length > 0 && (
        <div className="space-y-1">
          {correcao.zeradores_detectados.map((z, i) => (
            <div key={i} className="bg-error-container/30 p-2 rounded-lg text-xs">
              <span className="font-bold text-on-surface">{z.efeito === 'desconta' ? 'Desconto' : 'Zera'}: {z.descricao}</span>
              {z.justificativa && <p className="text-on-surface-variant mt-0.5">{z.justificativa}</p>}
            </div>
          ))}
        </div>
      )}
      {correcao.calculo_nota && <p className="text-[11px] text-on-surface-variant flex items-start gap-1"><span className="material-symbols-outlined text-sm text-outline">calculate</span> {correcao.calculo_nota}{correcao.numero_erros_linguisticos != null ? ` · ${correcao.numero_erros_linguisticos} desvio(s) de norma-padrão contados` : ''}</p>}
      {correcao.analise_linhas && <p className="text-xs text-on-surface-variant flex items-start gap-1"><span className="material-symbols-outlined text-sm text-outline">format_line_spacing</span> {correcao.analise_linhas}</p>}
      {correcao.notas_criterios && correcao.notas_criterios.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] uppercase font-bold text-outline">Por critério</span>
          {correcao.notas_criterios.map((n, i) => (
            <div key={i} className="text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-on-surface">{n.criterio}{n.item_edital ? <span className="text-outline font-normal"> · item {n.item_edital}</span> : null}</span>
                <span className="font-bold text-primary shrink-0">{n.pontos != null && n.peso != null ? `${n.pontos} / ${Math.round(n.peso * 10) / 10}` : `${n.percentual}%`}</span>
              </div>
              <div className="h-1.5 bg-surface-container rounded-full mt-1 overflow-hidden"><div className="h-full bg-primary rounded-full" style={{ width: `${n.percentual}%` }} /></div>
              {n.comentario && <p className="text-on-surface-variant mt-1">{n.comentario}</p>}
            </div>
          ))}
        </div>
      )}
      {correcao.analise_estrutura && (
        <div className="text-xs">
          <span className="text-[11px] uppercase font-bold text-outline block">Estrutura</span>
          <p className="text-on-surface-variant">{correcao.analise_estrutura}</p>
        </div>
      )}
    </div>
  );
}

function CadernoCard({ caderno, onExcluido, destaque = false }: { caderno: CadernoCaligrafia; onExcluido: () => void; destaque?: boolean }) {
  const [praticas, setPraticas] = useState<PraticaCaligrafia[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [modalUploadAberto, setModalUploadAberto] = useState(false);
  const [analisando, setAnalisando] = useState<string | null>(null);

  async function carregarPraticas() {
    setPraticas(await getPraticasCaligrafia(caderno.id));
    setCarregado(true);
  }

  useEffect(() => {
    if (!carregado) carregarPraticas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAnalisar(praticaId: string) {
    setAnalisando(praticaId);
    try {
      const resp = await fetch('/api/estudo/analisar-caligrafia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ praticaCaligrafiaId: praticaId }),
      });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra analisar agora.'); return; }
      await carregarPraticas();
    } catch (err) {
      console.error('Erro analisando caligrafia:', err);
      alert('Não deu pra conectar agora.');
    } finally {
      setAnalisando(null);
    }
  }

  async function handleExcluir() {
    if (!confirm('Excluir esse caderno e todas as práticas de caligrafia registradas nele?')) return;
    await deleteCadernoCaligrafia(caderno.id);
    onExcluido();
  }

  return (
    <div className={`bg-surface-container-lowest p-3 rounded-lg space-y-2 ${destaque ? 'border-2 border-tertiary' : 'border border-outline-variant/15'}`}>
      {destaque && (
        <p className="text-xs bg-tertiary-fixed/40 px-3 py-2 rounded-lg text-on-surface flex items-start gap-1.5">
          <span className="material-symbols-outlined text-sm text-tertiary">task_alt</span>
          <span><strong>Caderno gerado.</strong> Baixe o PDF, treine seguindo a 1ª página, depois volte aqui em <strong>Subir foto</strong> e peça a análise.</span>
        </p>
      )}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-sm font-bold text-on-surface">{caderno.modo === 'cobrir' && <span className="material-symbols-outlined text-sm text-tertiary align-middle mr-1" title="Cobrir o texto">ink_highlighter</span>}{caderno.tipo_treino && caderno.tipo_treino !== 'completo' ? TREINO_LABEL[caderno.tipo_treino] : caderno.titulo || 'Caderno de Caligrafia'}{caderno.tipo_treino && caderno.tipo_treino !== 'completo' && <span className="ml-1.5 text-[11px] font-normal text-outline">{caderno.estilo_letra === 'cursiva' ? 'cursiva' : 'de forma'}{caderno.grupo_id ? '' : ` · ${caderno.titulo || ''}`}</span>}{caderno.foco_letras && caderno.foco_letras.length > 0 ? <span className="ml-1.5 text-[11px] font-normal text-outline">foco: {caderno.foco_letras.join(', ')}</span> : null}</span>
        <div className="flex items-center gap-2">
          {caderno.pdf_url && <a href={caderno.pdf_url} target="_blank" rel="noreferrer" className="text-xs px-2.5 py-1 rounded-full bg-tertiary-container text-on-tertiary-container font-bold flex items-center gap-1"><span className="material-symbols-outlined text-xs">picture_as_pdf</span> Baixar PDF</a>}
          <button type="button" onClick={() => setModalUploadAberto(true)} className="text-xs px-2.5 py-1 rounded-full bg-surface-container text-on-surface-variant font-bold flex items-center gap-1"><span className="material-symbols-outlined text-xs">add_a_photo</span> Subir Foto</button>
          <button type="button" onClick={handleExcluir} className="text-outline hover:text-error"><span className="material-symbols-outlined text-sm">delete</span></button>
        </div>
      </div>

      {praticas.length > 0 && (
        <div className="space-y-1.5">
          {praticas.map((p) => (
            <div key={p.id} className="bg-surface-container-low p-2.5 rounded-lg text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-on-surface">{formatDate(p.data_pratica)}</span>
                <div className="flex items-center gap-2">
                  <a href={p.foto_url} target="_blank" rel="noreferrer" className="text-secondary underline">Ver foto</a>
                  {!p.feedback_geral && (
                    <button type="button" onClick={() => handleAnalisar(p.id)} disabled={analisando === p.id} className="px-2 py-0.5 rounded-full bg-tertiary text-on-tertiary font-bold disabled:opacity-50 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">auto_awesome</span> {analisando === p.id ? 'Analisando...' : 'Analisar'}
                    </button>
                  )}
                </div>
              </div>
              {p.feedback_geral && (
                <div className="space-y-1">
                  <div className="flex gap-1.5 flex-wrap">
                    {p.legibilidade && <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-bold">Legibilidade: {p.legibilidade}</span>}
                    {p.uniformidade && <span className="px-2 py-0.5 rounded-full bg-primary-fixed/60 text-on-primary-fixed-variant font-bold">Uniformidade: {p.uniformidade}</span>}
                    {p.nota_atribuida != null && <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-container font-bold">Nota: {p.nota_atribuida}</span>}
                  </div>
                  <p className="text-on-surface-variant italic">&quot;{p.feedback_geral}&quot;</p>
                  {p.letras_atencao && p.letras_atencao.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap"><span className="text-outline font-bold">Treinar:</span>{p.letras_atencao.map((l) => <span key={l} className="px-2 py-0.5 rounded bg-error-container/40 text-on-surface font-bold">{l}</span>)}</div>
                  )}
                  {p.pontos_fortes && p.pontos_fortes.length > 0 && <p className="text-on-surface-variant"><span className="font-bold text-secondary">Já está bom:</span> {p.pontos_fortes.join('; ')}</p>}
                  {p.orientacoes && p.orientacoes.length > 0 && (
                    <ul className="list-disc pl-4 text-on-surface-variant">{p.orientacoes.map((o, i) => <li key={i}>{o}</li>)}</ul>
                  )}
                  {p.letras_atencao && p.letras_atencao.length > 0 && <p className="text-[11px] text-outline">O próximo caderno que você gerar nesta fase já começa com um aquecimento dessas letras.</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalUploadAberto && (
        <ModalSubirFotoCaligrafia
          cadernoId={caderno.id}
          onClose={() => setModalUploadAberto(false)}
          onSalvo={async () => { setModalUploadAberto(false); await carregarPraticas(); }}
        />
      )}
    </div>
  );
}

function ModalSubirFotoCaligrafia({ cadernoId, onClose, onSalvo }: { cadernoId: string; onClose: () => void; onSalvo: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [dataPratica, setDataPratica] = useState(hojeISOLocal());
  const [salvando, setSalvando] = useState(false);

  async function handleSalvar() {
    if (!arquivo) return;
    setSalvando(true);
    try {
      const fotoUrl = await uploadEstudoArquivo(arquivo, 'caligrafia');
      await createPraticaCaligrafia(cadernoId, fotoUrl, dataPratica);
      onSalvo();
    } catch (err) {
      console.error('Erro subindo foto de caligrafia:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-sm w-full space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">Subir Foto Praticada</h3>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Data da prática</label>
          <input type="date" value={dataPratica} onChange={(e) => setDataPratica(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Foto do caderno praticado</label>
          <input type="file" accept="image/*" onChange={(e) => setArquivo(e.target.files?.[0] || null)} className="w-full text-sm" />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={handleSalvar} disabled={!arquivo || salvando} className="flex-1 py-2.5 rounded-full bg-tertiary text-on-tertiary text-sm font-bold disabled:opacity-50">
            {salvando ? 'Enviando...' : 'Salvar Foto'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** As 4 etapas da correção, na ordem que o dono definiu (24/set/2026). */
function EtapasCorrecao({ temTexto, temIA, temMentor, temComparacao }: { temTexto: boolean; temIA: boolean; temMentor: boolean; temComparacao: boolean }) {
  const etapas = [
    { rotulo: 'Sua redação', feito: temTexto },
    { rotulo: 'IA corrige sozinha', feito: temIA },
    { rotulo: 'Correção do mentor', feito: temMentor },
    { rotulo: 'IA confere o mentor', feito: temComparacao },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-1.5 text-[11px]">
      {etapas.map((e, i) => (
        <li key={e.rotulo} className="flex items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${e.feito ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container text-outline'}`}>
            <span className="material-symbols-outlined text-[13px]">{e.feito ? 'check_circle' : 'radio_button_unchecked'}</span> {i + 1}. {e.rotulo}
          </span>
          {i < etapas.length - 1 && <span className="text-outline">›</span>}
        </li>
      ))}
    </ol>
  );
}

function ResultadoComparacaoMentor({ a, onRefazer, refazendo }: { a: AnaliseMentorIA; onRefazer?: () => void; refazendo: boolean }) {
  const ALINHAMENTO: Record<string, { texto: string; cls: string }> = {
    alinhado: { texto: 'Mentor alinhado ao edital', cls: 'bg-secondary-container text-on-secondary-container' },
    parcial: { texto: 'Mentor parcialmente alinhado', cls: 'bg-tertiary-fixed text-on-tertiary-container' },
    divergente: { texto: 'Mentor diverge do edital', cls: 'bg-error-container text-on-error-container' },
  };
  const max = a.nota_maxima ? `/${a.nota_maxima}` : '';
  return (
    <div className="space-y-2">
      {(a.nota_ia_original != null || a.nota_mentor != null || a.nota_reavaliada != null) && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-surface-container-lowest rounded-lg p-2"><p className="text-[10px] text-outline font-bold uppercase">IA sozinha</p><p className="font-headline font-bold text-on-surface">{a.nota_ia_original ?? '—'}{a.nota_ia_original != null ? max : ''}</p></div>
          <div className="bg-surface-container-lowest rounded-lg p-2"><p className="text-[10px] text-outline font-bold uppercase">Mentor</p><p className="font-headline font-bold text-on-surface">{a.nota_mentor ?? '—'}</p></div>
          <div className="bg-surface-container-lowest rounded-lg p-2 border border-secondary/30"><p className="text-[10px] text-secondary font-bold uppercase">IA revisada</p><p className="font-headline font-bold text-secondary">{a.nota_reavaliada ?? '—'}{a.nota_reavaliada != null ? max : ''}</p></div>
        </div>
      )}
      {a.calculo_reavaliado && <p className="text-[11px] text-on-surface-variant">{a.calculo_reavaliado}</p>}
      {a.alinhamento && <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${ALINHAMENTO[a.alinhamento].cls}`}>{ALINHAMENTO[a.alinhamento].texto}</span>}
      {a.avaliacao_mentor && <p className="text-xs text-on-surface">{a.avaliacao_mentor}</p>}
      {a.orientacoes_certas && a.orientacoes_certas.length > 0 && (
        <div className="text-xs"><span className="font-bold text-secondary">O mentor acertou:</span><ul className="list-disc pl-4 text-on-surface-variant">{a.orientacoes_certas.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      )}
      {a.orientacoes_questionaveis && a.orientacoes_questionaveis.length > 0 && (
        <div className="text-xs"><span className="font-bold text-error">Questionável na orientação:</span><ul className="list-disc pl-4 text-on-surface-variant">{a.orientacoes_questionaveis.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      )}
      {a.comparacao_criterios && a.comparacao_criterios.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-bold text-on-surface">Comparação por critério</summary>
          <div className="mt-1.5 space-y-1.5">
            {a.comparacao_criterios.map((c, i) => (
              <div key={i} className="bg-surface-container-lowest rounded-lg p-2">
                <p className="font-bold text-on-surface">{c.criterio}</p>
                <p className="text-on-surface-variant"><span className="font-semibold">IA:</span> {c.ia}</p>
                <p className="text-on-surface-variant"><span className="font-semibold">Mentor:</span> {c.mentor}</p>
                <p className="text-outline italic">{c.comentario}</p>
              </div>
            ))}
          </div>
        </details>
      )}
      {a.discordancias && a.discordancias.length > 0 && (
        <details className="text-xs"><summary className="cursor-pointer font-bold text-on-surface">Onde a IA discorda ({a.discordancias.length})</summary><div className="mt-1 space-y-1">{a.discordancias.map((d, i) => <p key={i} className="text-on-surface-variant">{d}</p>)}</div></details>
      )}
      {a.concordancias && a.concordancias.length > 0 && (
        <details className="text-xs"><summary className="cursor-pointer font-bold text-on-surface">Onde a IA concorda ({a.concordancias.length})</summary><div className="mt-1 space-y-1">{a.concordancias.map((c, i) => <p key={i} className="text-on-surface-variant">{c}</p>)}</div></details>
      )}
      {a.pontos_adicionais && <p className="text-xs text-on-surface-variant"><span className="font-bold text-on-surface">Ninguém apontou:</span> {a.pontos_adicionais}</p>}
      {a.opiniao_geral && <p className="text-xs text-on-surface italic bg-surface-container-lowest p-2 rounded-lg">&quot;{a.opiniao_geral}&quot;</p>}
      {onRefazer && <button type="button" onClick={onRefazer} disabled={refazendo} className="text-[11px] text-secondary font-bold hover:underline disabled:opacity-50">{refazendo ? 'Comparando...' : 'Refazer comparação'}</button>}
    </div>
  );
}

function ModalSubirCorrecaoMentor({ praticaId, onClose, onSalvo }: { praticaId: string; onClose: () => void; onSalvo: (c: CorrecaoMentor) => void }) {
  const [tipoOrientacao, setTipoOrientacao] = useState('Mentoria Particular');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [observacoes, setObservacoes] = useState('');
  const [notaMentor, setNotaMentor] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function handleSalvar() {
    setSalvando(true);
    try {
      let anexoUrl: string | null = null;
      if (arquivo) anexoUrl = await uploadEstudoArquivo(arquivo, 'correcoes-mentor');
      const nota = notaMentor ? parseFloat(notaMentor.replace(',', '.')) : null;
      const criada = await createCorrecaoMentor({ pratica_id: praticaId, tipo_orientacao: tipoOrientacao, anexo_url: anexoUrl, observacoes_mentor: observacoes.trim() || null, nota_mentor: Number.isFinite(nota) ? nota : null });
      onSalvo(criada);
    } catch (err) {
      console.error('Erro salvando correção do mentor:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">Subir Correção do Mentor</h3>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Tipo de orientação</label>
          <select value={tipoOrientacao} onChange={(e) => setTipoOrientacao(e.target.value)} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm">
            <option>Mentoria Particular</option>
            <option>Curso Preparatório</option>
            <option>Grupo de Estudos</option>
            <option>Outro</option>
          </select>
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Arquivo da correção (PDF ou imagem)</label>
          <input type="file" accept=".pdf,image/*" onChange={(e) => setArquivo(e.target.files?.[0] || null)} className="w-full text-sm" />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Nota que o mentor deu (opcional)</label>
          <input value={notaMentor} onChange={(e) => setNotaMentor(e.target.value.replace(/[^0-9,.]/g, ''))} placeholder="Ex: 72" className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Observações do que o mentor destacou</label>
          <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={3} placeholder="Resuma as principais orientações recebidas..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={handleSalvar} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-secondary text-on-secondary text-sm font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar Correção'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Banco de Textos Avulso pra Caligrafia — pedido em
 *  23/set/2026. Global (não depende do tema/prova), pensado pra
 *  treinar a técnica da letra e, ao mesmo tempo, aproveitar a
 *  leitura de textos famosos/literários de domínio público. */
/** Treino de Caligrafia — seção reorganizada em 24/set/2026 a pedido de
 *  o dono (visual minimalista, no padrão do módulo):
 *  - "Redação para cobrir": a IA escreve um texto completo no formato
 *    da prova deste concurso, sobre um tema cotado ou eixo do edital, e
 *    o caderno vem com o texto em cinza para passar a caneta por cima —
 *    treina a letra e o assunto ao mesmo tempo.
 *  - Banco de textos curtos (lista compacta) para cópia guiada.
 *  - Meus cadernos: baixar, subir foto e pedir análise. */
const TREINO_LABEL: Record<string, string> = {
  completo: 'Caderno completo',
  aquecimento: 'Aquecimento de letras',
  cobrir_folha: 'Cobrir na folha',
  copiar_folha: 'Copiar na folha',
  simulado: 'Simulado em branco',
  cobrir: 'Cobrir o texto',
  copiar: 'Copiar o texto',
};

/** Junta os treinos gerados juntos (mesmo grupo_id), mantendo a ordem. */
function agruparCadernos(lista: CadernoCaligrafia[]): { chave: string; titulo: string; itens: CadernoCaligrafia[] }[] {
  const grupos: { chave: string; titulo: string; itens: CadernoCaligrafia[] }[] = [];
  for (const c of lista) {
    const chave = c.grupo_id || c.id;
    const existente = grupos.find((g) => g.chave === chave);
    if (existente) existente.itens.push(c);
    else grupos.push({ chave, titulo: c.titulo || 'Caderno', itens: [c] });
  }
  return grupos;
}

function BancoTextosSecao({ faseId, temas, eixos }: { faseId: string; temas: TemaCotado[]; eixos: string[] }) {
  const [textos, setTextos] = useState<TextoBancoCaligrafia[]>([]);
  const [cadernosAvulsos, setCadernosAvulsos] = useState<CadernoCaligrafia[]>([]);
  const [novoCadernoId, setNovoCadernoId] = useState<string | null>(null);
  const [guiaAberto, setGuiaAberto] = useState(false);
  const [aba, setAba] = useState<'cobrir' | 'textos' | 'cadernos'>('cobrir');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas');
  const [loading, setLoading] = useState(true);
  const [gerando, setGerando] = useState(false);
  const [gerandoCadernoId, setGerandoCadernoId] = useState<string | null>(null);
  const [expandido, setExpandido] = useState(false);
  const [assuntoCobrir, setAssuntoCobrir] = useState('');
  const [estilo, setEstilo] = useState<'forma' | 'cursiva'>('forma');
  const [treinos, setTreinos] = useState<Record<string, boolean>>({ cobrir_folha: true, copiar_folha: false, simulado: true, aquecimento: false });
  const [novoGrupoId, setNovoGrupoId] = useState<string | null>(null);
  const [gerandoCobrir, setGerandoCobrir] = useState(false);
  const [mostrarTodosCadernos, setMostrarTodosCadernos] = useState(false);

  const carregar = useCallback(async () => {
    const [ts, cads] = await Promise.all([getBancoTextosCaligrafia(), getCadernosCaligrafiaDaFase(faseId)]);
    setTextos(ts);
    setCadernosAvulsos(cads.filter((c) => !c.pratica_id).sort((a, b) => b.created_at.localeCompare(a.created_at)));
    setLoading(false);
  }, [faseId]);

  useEffect(() => {
    if (expandido) carregar();
  }, [expandido, carregar]);

  async function aposGerarCaderno(json: { ok: boolean; motivo?: string; aviso?: string | null; caderno?: { id: string }; cadernos?: { id: string; grupo_id?: string | null }[] }) {
    if (!json.ok) { alert(json.motivo || 'Não deu pra gerar o caderno agora.'); if (!json.cadernos?.length) return; }
    setNovoCadernoId(json.caderno?.id || null);
    setNovoGrupoId(json.cadernos?.[0]?.grupo_id || null);
    await carregar();
    setAba('cadernos');
    if (json.aviso) alert(json.aviso);
  }

  async function handleGerarCobrir() {
    setGerandoCobrir(true);
    try {
      const [tipo, valor] = assuntoCobrir.split('::');
      const resp = await fetch('/api/estudo/gerar-redacao-treino-caligrafia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faseId, temaId: tipo === 'tema' ? valor : null, eixo: tipo === 'eixo' ? valor : null, estilo, treinos: Object.keys(treinos).filter((k) => treinos[k]) }),
      });
      await aposGerarCaderno(await resp.json());
    } catch (err) {
      console.error('Erro gerando redação para cobrir:', err);
      alert('Não deu pra conectar agora.');
    } finally {
      setGerandoCobrir(false);
    }
  }

  async function handleGerarMais() {
    setGerando(true);
    try {
      const resp = await fetch('/api/estudo/gerar-banco-textos-caligrafia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantidade: 6, faseId }) });
      const json = await resp.json();
      if (!json.ok) { alert(json.motivo || 'Não deu pra gerar textos agora.'); return; }
      await carregar();
    } catch (err) {
      console.error('Erro gerando banco de textos:', err);
      alert('Não deu pra conectar agora.');
    } finally {
      setGerando(false);
    }
  }

  async function handleGerarCadernoDoTexto(texto: TextoBancoCaligrafia, modo: 'copiar' | 'cobrir') {
    setGerandoCadernoId(texto.id);
    try {
      const resp = await fetch('/api/estudo/gerar-caderno-caligrafia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ faseId, textoBase: texto.texto, titulo: `${CATEGORIA_LABEL[texto.categoria] || 'Texto'}${texto.autor ? ` — ${texto.autor}` : ''}`, origem: 'banco_geral', tipo: modo, estilo }),
      });
      await aposGerarCaderno(await resp.json());
    } catch (err) {
      console.error('Erro gerando caderno do banco:', err);
      alert('Não deu pra conectar agora.');
    } finally {
      setGerandoCadernoId(null);
    }
  }

  const textosFiltrados = categoriaFiltro === 'todas' ? textos : textos.filter((t) => t.categoria === categoriaFiltro);
  const cadernosVisiveis = mostrarTodosCadernos ? cadernosAvulsos : cadernosAvulsos.slice(0, 8);
  const abas: { id: 'cobrir' | 'textos' | 'cadernos'; label: string; qtd?: number }[] = [
    { id: 'cobrir', label: 'Redação na folha' },
    { id: 'textos', label: 'Textos curtos' },
    { id: 'cadernos', label: 'Meus cadernos', qtd: cadernosAvulsos.length },
  ];

  return (
    <section className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/30 estudo-shadow space-y-3">
      <button type="button" onClick={() => setExpandido((v) => !v)} className="w-full flex items-center justify-between gap-2">
        <h2 className="font-bold text-sm text-on-surface flex items-center gap-1.5">
          <span className="material-symbols-outlined text-tertiary text-lg">draw</span> Treino de Caligrafia
        </h2>
        <span className="material-symbols-outlined text-outline">{expandido ? 'keyboard_arrow_up' : 'keyboard_arrow_down'}</span>
      </button>
      {!expandido && <p className="text-xs text-on-surface-variant">Cadernos em PDF para cobrir ou copiar textos do seu concurso, com análise da sua letra pela IA.</p>}

      {expandido && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex gap-1">
              {abas.map((a) => (
                <button key={a.id} type="button" onClick={() => setAba(a.id)} className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${aba === a.id ? 'bg-tertiary text-on-tertiary' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'}`}>
                  {a.label}{a.qtd ? ` (${a.qtd})` : ''}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setGuiaAberto((v) => !v)} className="text-xs text-secondary font-bold flex items-center gap-0.5 hover:underline">
              <span className="material-symbols-outlined text-sm">help</span> Como treinar
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-on-surface-variant">Letra:</span>
            {(['forma', 'cursiva'] as const).map((e) => (
              <button key={e} type="button" onClick={() => setEstilo(e)} className={`px-2.5 py-0.5 rounded-full font-bold border ${estilo === e ? 'border-tertiary text-tertiary bg-tertiary-fixed/30' : 'border-outline-variant/40 text-on-surface-variant'}`}>
                {e === 'forma' ? 'De forma' : 'Cursiva'}
              </button>
            ))}
            <span className="material-symbols-outlined text-sm text-outline cursor-help" title="As bancas aceitam cursiva ou de forma, desde que maiúsculas e minúsculas fiquem claras (norma-padrão). Letra bastão (só maiúsculas) não é oferecida porque esconde essa diferença.">info</span>
          </div>

          {guiaAberto && (
            <ol className="list-decimal pl-5 text-xs text-on-surface-variant space-y-0.5 bg-surface-container-low rounded-lg p-3">
              <li>Gere um caderno: <strong>cobrir</strong> (passa a caneta sobre o texto em cinza) é o melhor começo; <strong>copiar</strong> vem depois.</li>
              <li>Leia a 1ª página do PDF e treine 15–20 min com a caneta da prova.</li>
              <li>Fotografe as páginas com boa luz e suba em <strong>Meus cadernos</strong>.</li>
              <li>Peça a análise: o próximo caderno já vem focado nas letras que você precisa melhorar.</li>
            </ol>
          )}

          {loading ? (
            <div className="h-16 bg-surface-container-low rounded-lg animate-pulse" />
          ) : (
            <>
              {aba === 'cobrir' && (
                <div className="space-y-2">
                  <p className="text-xs text-on-surface-variant">A IA escreve uma redação no formato da sua prova, revisada pela norma-padrão e distribuída nas linhas da folha do edital. Cada treino vira um PDF separado, com foto e análise próprias.</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {(['cobrir_folha', 'copiar_folha', 'simulado', 'aquecimento'] as const).map((t) => (
                      <label key={t} className="flex items-center gap-1.5 text-xs text-on-surface">
                        <input type="checkbox" checked={!!treinos[t]} onChange={(e) => setTreinos((atual) => ({ ...atual, [t]: e.target.checked }))} className="w-3.5 h-3.5" /> {TREINO_LABEL[t]}
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <select value={assuntoCobrir} onChange={(e) => setAssuntoCobrir(e.target.value)} className="flex-1 min-w-[200px] bg-surface-container-low rounded-full px-3 py-1.5 text-xs">
                      <option value="">{eixos.length > 0 ? 'Eixo do edital sorteado' : 'Escolha um tema'}</option>
                      {temas.length > 0 && <optgroup label="Meus temas">{temas.map((t) => <option key={t.id} value={`tema::${t.id}`}>{t.titulo}</option>)}</optgroup>}
                      {eixos.length > 0 && <optgroup label="Eixos do edital">{eixos.map((e) => <option key={e} value={`eixo::${e}`}>{e}</option>)}</optgroup>}
                    </select>
                    <button type="button" onClick={handleGerarCobrir} disabled={gerandoCobrir || Object.values(treinos).every((v) => !v) || (!assuntoCobrir && eixos.length === 0 && !(treinos.aquecimento && Object.entries(treinos).filter(([, v]) => v).length === 1))} className="px-3 py-1.5 rounded-full bg-tertiary text-on-tertiary text-xs font-bold disabled:opacity-50 flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">auto_awesome</span> {gerandoCobrir ? 'Preparando...' : `Gerar ${Object.values(treinos).filter(Boolean).length} treino(s)`}
                    </button>
                  </div>
                </div>
              )}

              {aba === 'textos' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <select value={categoriaFiltro} onChange={(e) => setCategoriaFiltro(e.target.value)} className="px-3 py-1 bg-surface-container-low rounded-full text-xs">
                      <option value="todas">Todas</option>
                      {Object.entries(CATEGORIA_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <button type="button" onClick={handleGerarMais} disabled={gerando} className="text-xs px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-bold disabled:opacity-50 flex items-center gap-1 hover:bg-surface-container">
                      <span className="material-symbols-outlined text-sm">add</span> {gerando ? 'Gerando...' : 'Mais textos'}
                    </button>
                  </div>
                  {textosFiltrados.length === 0 ? (
                    <p className="text-xs text-on-surface-variant text-center py-3">Nenhum texto ainda — clique em &quot;Mais textos&quot;.</p>
                  ) : (
                    <ul className="divide-y divide-outline-variant/15">
                      {textosFiltrados.map((t) => (
                        <li key={t.id} className="py-2 flex items-start gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-on-surface line-clamp-2">{t.texto}</p>
                            <p className="text-[11px] text-outline mt-0.5">{CATEGORIA_LABEL[t.categoria] || t.categoria}{t.dificuldade ? ` · ${t.dificuldade}` : ''}{t.autor ? ` · ${t.autor}` : ''}</p>
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <button type="button" title="Caderno para cobrir" onClick={() => handleGerarCadernoDoTexto(t, 'cobrir')} disabled={gerandoCadernoId === t.id} className="w-7 h-7 rounded-full bg-tertiary-fixed/50 text-on-tertiary-container flex items-center justify-center disabled:opacity-40 hover:bg-tertiary-fixed">
                              <span className="material-symbols-outlined text-sm">{gerandoCadernoId === t.id ? 'hourglass_top' : 'ink_highlighter'}</span>
                            </button>
                            <button type="button" title="Caderno para copiar" onClick={() => handleGerarCadernoDoTexto(t, 'copiar')} disabled={gerandoCadernoId === t.id} className="w-7 h-7 rounded-full bg-surface-container-low text-on-surface-variant flex items-center justify-center disabled:opacity-40 hover:bg-surface-container">
                              <span className="material-symbols-outlined text-sm">edit_note</span>
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {aba === 'cadernos' && (
                <div className="space-y-2">
                  {cadernosAvulsos.length === 0 ? (
                    <p className="text-xs text-on-surface-variant text-center py-3">Nenhum caderno ainda. Gere um em &quot;Redação para cobrir&quot; ou &quot;Textos curtos&quot;.</p>
                  ) : (
                    <>
                      {agruparCadernos(cadernosVisiveis).map((g) => (
                        <div key={g.chave} className={`rounded-xl border p-2.5 space-y-2 ${g.chave === novoGrupoId ? 'border-tertiary' : 'border-outline-variant/20'}`}>
                          {g.itens.length > 1 && (
                            <p className="text-xs font-bold text-on-surface px-1">{g.titulo} <span className="font-normal text-outline">· {g.itens.length} treinos · {g.itens[0].estilo_letra === 'cursiva' ? 'cursiva' : 'de forma'}</span></p>
                          )}
                          {g.itens.map((c) => (
                            <CadernoCard key={c.id} caderno={c} destaque={c.id === novoCadernoId || (g.chave === novoGrupoId && g.itens[0].id === c.id)} onExcluido={() => setCadernosAvulsos((atual) => atual.filter((x) => x.id !== c.id))} />
                          ))}
                        </div>
                      ))}
                      {cadernosAvulsos.length > 8 && (
                        <button type="button" onClick={() => setMostrarTodosCadernos((v) => !v)} className="text-xs text-secondary font-bold hover:underline">{mostrarTodosCadernos ? 'Mostrar menos' : `Ver todos (${cadernosAvulsos.length})`}</button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function ModalEspelho({ tema, onClose, onSalvo }: { tema: TemaCotado; onClose: () => void; onSalvo: () => void }) {
  const [texto, setTexto] = useState(tema.espelho_texto || '');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSalvar() {
    setSalvando(true);
    try {
      let espelhoUrl = tema.espelho_url;
      if (arquivo) espelhoUrl = await uploadEstudoArquivo(arquivo, 'espelhos-banca');
      await updateTemaCotado(tema.id, { espelho_texto: texto.trim() || null, espelho_url: espelhoUrl });
      onSalvo();
    } catch (err) {
      console.error('Erro salvando espelho da banca:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold text-lg">Espelho da Banca</h3>
        <p className="text-xs text-on-surface-variant -mt-2">Cole o texto ou anexe o documento que você encontrou — referência real, não é gerado pelo sistema.</p>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Texto do espelho (opcional)</label>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={5} placeholder="Cole aqui o critério oficial que você encontrou..." className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm resize-none" />
        </div>
        <div>
          <label className="text-xs text-on-surface-variant block mb-1">Ou anexe um arquivo (PDF/imagem)</label>
          <input type="file" accept=".pdf,image/*" onChange={(e) => setArquivo(e.target.files?.[0] || null)} className="w-full text-sm" />
          {tema.espelho_url && !arquivo && <a href={tema.espelho_url} target="_blank" rel="noreferrer" className="text-xs text-secondary underline block mt-1">Já tem um arquivo anexado — ver</a>}
        </div>
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
          <button type="button" onClick={handleSalvar} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-secondary text-on-secondary text-sm font-bold disabled:opacity-50">
            {salvando ? 'Salvando...' : 'Salvar Espelho'}
          </button>
        </div>
      </div>
    </div>
  );
}
