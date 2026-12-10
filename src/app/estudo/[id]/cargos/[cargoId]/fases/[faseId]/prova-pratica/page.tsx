'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getCriteriosAvaliacao, createCriterioAvaliacao, updateCriterioAvaliacao, deleteCriterioAvaliacao,
  getPenalidadesFase, salvarPenalidadeFase, excluirPenalidadeFase,
  getSimuladosPraticos, salvarSimuladoPratico, excluirSimuladoPratico, salvarEtapaConfig,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { useEtapaBase, CARATER_OPCOES, rotuloCarater, texto, numero, CARD_ETAPA } from '@/components/estudo/etapa/useEtapaBase';
import { TrilhaEtapa } from '@/components/estudo/etapa/TrilhaEtapa';
import { ModalCampos } from '@/components/estudo/etapa/ModalCampos';
import { ArquivosEtapa } from '@/components/estudo/etapa/ArquivosEtapa';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import type { CriterioAvaliacao, EtapaConfig, PenalidadeFase, SimuladoPratico } from '@/types/estudo';

/** Prova Prática Específica — redesenho do Stitch em 28/set/2026
 * . Barema real por etapas avaliativas (estudo_fase_criterio,
 *  com bloco, peso e "dominado no treino"), penalidades e fatores de
 *  eliminação (estudo_fase_penalidade), simulados técnicos com tempo,
 *  faltas e pontuação calculada (estudo_fase_simulado_pratico) e as
 *  regras gerais (estudo_fase_etapa_config: caráter, descrição, nota
 *  mínima, tempo limite, barema oficial). */

const CORES_BLOCO = ['bg-secondary-fixed text-secondary', 'bg-tertiary-container text-tertiary', 'bg-primary-container text-primary'];
const CORES_TOTAL = ['bg-secondary-container text-on-secondary-container', 'bg-tertiary-container text-on-tertiary-container', 'bg-primary-container text-on-primary-container'];
const SEM_BLOCO = 'Itens do barema';

const fmt = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const parseNum = (t: string) => { const v = parseFloat((t || '').replace(',', '.')); return Number.isFinite(v) ? v : null; };
function segundos(t: string | null): number | null {
  if (!t) return null;
  const m = /^(\d{1,3}):(\d{2})$/.exec(t.trim());
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}

export default function ProvaPraticaPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const { fase, cargo, concurso, posicao, config, setConfig, loading } = useEtapaBase(params);
  const [criterios, setCriterios] = useState<CriterioAvaliacao[]>([]);
  const [penalidades, setPenalidades] = useState<PenalidadeFase[]>([]);
  const [simulados, setSimulados] = useState<SimuladoPratico[]>([]);
  const [modal, setModal] = useState<'regras' | 'criterio' | null>(null);
  const [criterioEdit, setCriterioEdit] = useState<CriterioAvaliacao | null>(null);
  const [blocoNovo, setBlocoNovo] = useState('');
  const [novaPen, setNovaPen] = useState<{ tipo: PenalidadeFase['tipo']; descricao: string; pontos: string } | null>(null);

  // Simulado
  const formRef = useRef<HTMLDivElement>(null);
  const [tempo, setTempo] = useState('');
  const [faltas, setFaltas] = useState(0);
  const [modulo, setModulo] = useState('__completo__');
  const [base, setBase] = useState('');
  const [salvandoSim, setSalvandoSim] = useState(false);

  const carregar = useCallback(async () => {
    const [c, p, s] = await Promise.all([getCriteriosAvaliacao(params.faseId), getPenalidadesFase(params.faseId), getSimuladosPraticos(params.faseId)]);
    setCriterios(c);
    setPenalidades(p);
    setSimulados(s);
  }, [params.faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading || !fase) return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;

  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');
  const blocos: string[] = [];
  for (const c of criterios) { const b = c.bloco || SEM_BLOCO; if (!blocos.includes(b)) blocos.push(b); }
  const totalGeral = criterios.reduce((s, c) => s + (c.peso_pontos || 0), 0);
  const minimo = numero(config, 'nota_minima');
  const tempoLimite = texto(config, 'tempo_limite');
  const desconto = penalidades.find((p) => p.tipo === 'desconto' && p.pontos)?.pontos || 0;

  const doModulo = modulo === '__completo__' ? criterios : criterios.filter((c) => (c.bloco || SEM_BLOCO) === modulo);
  const totalModulo = doModulo.reduce((s, c) => s + (c.peso_pontos || 0), 0);
  const baseSugerida = doModulo.filter((c) => c.dominado).reduce((s, c) => s + (c.peso_pontos || 0), 0);
  const baseNum = base === '' ? baseSugerida : (parseNum(base) ?? 0);
  const pontosFinal = Math.max(0, baseNum - faltas * desconto);
  const limiarModulo = minimo != null && totalGeral > 0 ? (modulo === '__completo__' ? minimo : (minimo / totalGeral) * totalModulo) : null;
  const aprovadoSim = limiarModulo != null ? pontosFinal >= limiarModulo : null;

  // Métricas dos simulados
  const comPct = simulados.filter((s) => s.pontos != null && s.total).map((s) => (s.pontos! / s.total!) * 100);
  const precisaoMedia = comPct.length ? Math.round(comPct.reduce((a, b) => a + b, 0) / comPct.length) : null;
  const ultimo = simulados[0] || null;
  const anterior = simulados[1] || null;
  const deltaTempo = ultimo && anterior ? (() => { const a = segundos(ultimo.tempo); const b = segundos(anterior.tempo); return a != null && b != null ? b - a : null; })() : null;
  const deltaPontos = ultimo?.pontos != null && anterior?.pontos != null ? ultimo.pontos - anterior.pontos : null;

  // ---------- ações ----------
  async function alternarDominado(c: CriterioAvaliacao) {
    await updateCriterioAvaliacao(c.id, { dominado: !c.dominado });
    await carregar();
  }

  async function salvarCriterio(v: Record<string, string>) {
    const dados = { nome: v.nome.trim(), bloco: v.bloco.trim() || null, peso_pontos: parseNum(v.peso), regra: v.regra.trim() || null, descricao: v.descricao.trim() || null };
    if (!dados.nome) return;
    if (criterioEdit) await updateCriterioAvaliacao(criterioEdit.id, dados);
    else await createCriterioAvaliacao({ fase_id: params.faseId, icone: 'sports_score', ...dados });
    setModal(null);
    setCriterioEdit(null);
    await carregar();
  }

  async function excluirCriterio() {
    if (!criterioEdit || !confirm(`Excluir "${criterioEdit.nome}" do barema?`)) return;
    await deleteCriterioAvaliacao(criterioEdit.id);
    setModal(null);
    setCriterioEdit(null);
    await carregar();
  }

  async function salvarRegras(v: Record<string, string>, arquivos: Record<string, File | null>) {
    const url = arquivos.barema ? await uploadEstudoArquivo(arquivos.barema, 'editais') : config?.modelo_url || null;
    const cfg = await salvarEtapaConfig(params.faseId, {
      carater: (v.carater || null) as EtapaConfig['carater'],
      aviso_edital: v.descricao.trim() || null,
      modelo_url: url,
      textos: { ...(config?.textos || {}), nota_minima: v.nota_minima.trim() || null, tempo_limite: v.tempo_limite.trim() || null },
    });
    setConfig(cfg);
    setModal(null);
  }

  async function salvarPen() {
    if (!novaPen || !novaPen.descricao.trim()) return;
    await salvarPenalidadeFase({ fase_id: params.faseId, tipo: novaPen.tipo, descricao: novaPen.descricao.trim(), pontos: novaPen.tipo === 'desconto' ? parseNum(novaPen.pontos) : null });
    setNovaPen(null);
    await carregar();
  }

  async function removerPen(p: PenalidadeFase) {
    if (!confirm('Excluir esta penalidade?')) return;
    await excluirPenalidadeFase(p.id);
    await carregar();
  }

  async function salvarSimulado() {
    setSalvandoSim(true);
    try {
      await salvarSimuladoPratico({
        fase_id: params.faseId, data: hojeISOLocal(), tempo: tempo.trim() || null, faltas,
        modulo: modulo === '__completo__' ? 'Circuito completo' : modulo,
        pontos: pontosFinal, total: totalModulo || null, aprovado: aprovadoSim,
      });
      setTempo(''); setFaltas(0); setBase('');
      await carregar();
    } catch (err) {
      console.error('Erro ao salvar simulado:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoSim(false);
    }
  }

  async function removerSimulado(s: SimuladoPratico) {
    if (!confirm('Excluir este simulado do histórico?')) return;
    await excluirSimuladoPratico(s.id);
    await carregar();
  }

  const statusTreino = !ultimo ? { txt: 'Sem simulado', cor: 'bg-outline' } : ultimo.aprovado ? { txt: 'Pronto pro Teste', cor: 'bg-secondary' } : { txt: 'Em treino', cor: 'bg-primary' };

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-8">
      <TrilhaEtapa concursoId={params.id} cargoId={params.cargoId} concursoNome={concurso?.nome} cargoNome={cargo?.nome_cargo} rotuloFase={`${posicao ? `Fase ${posicao}: ` : 'Fase: '}${nomeFase}`}>
        {config?.modelo_url ? (
          <a href={config.modelo_url} target="_blank" rel="noreferrer" className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container text-label-sm font-label-sm font-bold">
            <span className="material-symbols-outlined text-[16px]">description</span> Consultar Barema de Avaliação
          </a>
        ) : (
          <button type="button" onClick={() => setModal('regras')} className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container text-label-sm font-label-sm font-bold">
            <span className="material-symbols-outlined text-[16px]">upload</span> Enviar barema oficial
          </button>
        )}
        <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="tactile-bounce inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-primary text-on-primary text-label-sm font-label-sm font-bold shadow-sm">
          <span className="material-symbols-outlined text-[16px]">play_circle</span> Simular Prova Técnica
        </button>
      </TrilhaEtapa>

      {/* Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${CARD_ETAPA} lg:col-span-8 p-6 md:p-8 flex flex-col justify-between relative overflow-hidden`}>
          <div className="absolute -right-12 -top-12 w-48 h-48 bg-primary-fixed/20 rounded-full blur-2xl pointer-events-none" />
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="inline-flex items-center gap-1 bg-secondary-fixed text-on-secondary-fixed text-label-sm font-label-sm px-3 py-1 rounded-full font-bold">
                <span className="material-symbols-outlined text-[14px]">assignment_turned_in</span>
                {rotuloCarater(config?.carater) || 'Caráter não informado'}{totalGeral > 0 ? ` (Barema: ${fmt(totalGeral)} pontos)` : ''}
              </span>
              <span className="bg-tertiary-container text-on-tertiary-container text-label-sm font-label-sm px-3 py-1 rounded-full font-bold">Etapa Prática Oficial</span>
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface font-extrabold mb-3 tracking-tight">{nomeFase}</h1>
            <p className="text-body-md text-on-surface-variant max-w-2xl whitespace-pre-line">
              {config?.aviso_edital || 'Consolidador do barema oficial: acompanhe os critérios, as penalidades e o tempo de execução, e registre simulados para medir sua pontuação.'}
            </p>
            <button type="button" onClick={() => setModal('regras')} className="mt-2 text-xs font-bold text-primary hover:underline flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">edit</span> Editar regras do edital
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 pt-6 border-t border-surface-container relative">
            <div className="p-3 bg-surface-container-low rounded-2xl">
              <span className="text-label-sm font-label-sm text-outline block mb-1">Pontuação Mínima</span>
              <div className="flex items-baseline gap-1">
                <span className="text-headline-md font-headline-md text-primary font-bold">{fmt(minimo)}</span>
                <span className="text-body-md text-on-surface-variant">/ {fmt(totalGeral || null)} pts</span>
              </div>
              <span className="text-[11px] font-bold text-secondary">{minimo != null ? 'Mínimo para aprovação' : 'Informe nas regras'}</span>
            </div>
            <div className="p-3 bg-surface-container-low rounded-2xl">
              <span className="text-label-sm font-label-sm text-outline block mb-1">Tempo Limite</span>
              <div className="text-headline-md font-headline-md text-secondary font-bold">{tempoLimite || '—'}</div>
              <span className="text-[11px] font-bold text-secondary">{tempoLimite ? 'Execução cronometrada' : 'Informe nas regras'}</span>
            </div>
            <div className="p-3 bg-surface-container-low rounded-2xl">
              <span className="text-label-sm font-label-sm text-outline block mb-1">Status do Treino</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`w-2.5 h-2.5 rounded-full ${statusTreino.cor}`} />
                <span className="text-body-md font-bold text-on-surface">{statusTreino.txt}</span>
              </div>
              <span className="text-[11px] font-bold text-primary">{precisaoMedia != null ? `${precisaoMedia}% de precisão média` : 'Registre um simulado'}</span>
            </div>
          </div>
        </div>

        {/* Ritmo de simulação (sem mascote) */}
        <div className={`${CARD_ETAPA} lg:col-span-4 bg-primary-fixed/30 p-6 flex flex-col justify-between`}>
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-surface-container-lowest rounded-full text-label-sm font-label-sm font-bold text-primary">
              <span className="material-symbols-outlined text-[15px]">emoji_flags</span> Ritmo de Simulação
            </span>
            <span className="text-label-sm font-label-sm text-on-primary-fixed-variant">{simulados.length} {simulados.length === 1 ? 'simulado' : 'simulados'}</span>
          </div>
          <div className="my-4 flex flex-col items-center text-center">
            <div className="w-20 h-20 rounded-full bg-primary-container flex items-center justify-center text-primary shadow-md">
              <span className="material-symbols-outlined text-4xl">{deltaPontos != null && deltaPontos < 0 ? 'trending_down' : 'trending_up'}</span>
            </div>
            <p className="text-[18px] text-on-primary-fixed mt-3 font-bold">
              {ultimo ? `Último: ${fmt(ultimo.pontos)}${ultimo.total ? ` / ${fmt(ultimo.total)}` : ''} pts` : 'Nenhum simulado ainda'}
            </p>
            <p className="text-sm text-on-primary-fixed-variant px-4">
              {!ultimo ? 'Registre um simulado técnico para acompanhar sua evolução.'
                : [deltaPontos != null ? `${deltaPontos >= 0 ? '+' : ''}${fmt(deltaPontos)} pts em relação ao anterior` : null,
                   deltaTempo != null && deltaTempo !== 0 ? `tempo ${deltaTempo > 0 ? 'caiu' : 'subiu'} ${Math.abs(deltaTempo)} s` : null].filter(Boolean).join(' · ') || `Registrado em ${formatDate(ultimo.data)}.`}
            </p>
          </div>
          <div className="bg-surface-container-lowest rounded-2xl p-3.5">
            <div className="flex justify-between items-center text-xs font-bold mb-1.5">
              <span className="text-on-surface">Precisão Média</span>
              <span className="text-primary">{precisaoMedia != null ? `${precisaoMedia}%` : '—'}</span>
            </div>
            <div className="w-full bg-surface-container rounded-full h-2.5 overflow-hidden">
              <div className="bg-primary h-2.5 rounded-full transition-all duration-500" style={{ width: `${precisaoMedia || 0}%` }} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-secondary-fixed text-on-secondary-fixed rounded-lg"><span className="material-symbols-outlined text-[20px]">fact_check</span></span>
              <h2 className="text-headline-md font-headline-md text-on-surface font-bold">Critérios do Barema e Checklist de Execução Técnica</h2>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-outline">{blocos.length} {blocos.length === 1 ? 'Etapa Avaliativa' : 'Etapas Avaliativas'}</span>
              <button type="button" onClick={() => { setCriterioEdit(null); setBlocoNovo(''); setModal('criterio'); }} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">+ Critério</button>
            </div>
          </div>
          <p className="text-xs text-on-surface-variant -mt-2">Marque os itens que você já executa bem no treino — eles viram a base da pontuação do simulado.</p>

          {blocos.length === 0 && (
            <div className={`${CARD_ETAPA} p-8 text-center text-sm text-on-surface-variant`}>Nenhum critério cadastrado. Copie do barema do edital cada item com seu peso em pontos.</div>
          )}

          {blocos.map((b, bi) => {
            const itens = criterios.filter((c) => (c.bloco || SEM_BLOCO) === b);
            const total = itens.reduce((s, c) => s + (c.peso_pontos || 0), 0);
            return (
              <div key={b} className={`${CARD_ETAPA} p-6`}>
                <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-surface-container">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-sm shrink-0 ${CORES_BLOCO[bi % 3]}`}>{bi + 1}</span>
                    <h3 className="text-[18px] text-on-surface font-bold">{b}</h3>
                  </div>
                  <span className={`text-label-sm font-label-sm px-3 py-1 rounded-full font-bold shrink-0 ${CORES_TOTAL[bi % 3]}`}>Total: {fmt(total)} pts</span>
                </div>
                <div className="space-y-3">
                  {itens.map((c) => (
                    <div key={c.id} className="flex items-start gap-3 p-3.5 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors border border-surface-container">
                      <input type="checkbox" checked={!!c.dominado} onChange={() => alternarDominado(c)} className="mt-1 w-5 h-5 rounded text-primary focus:ring-primary border-outline-variant" aria-label={`Dominado: ${c.nome}`} />
                      <button type="button" onClick={() => { setCriterioEdit(c); setModal('criterio'); }} className="flex-grow text-left min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-body-md font-bold text-on-surface">{c.nome}</span>
                          {c.peso_pontos != null && <span className="text-label-sm font-label-sm text-primary font-bold bg-primary-fixed/50 px-2.5 py-0.5 rounded-full shrink-0">Peso {fmt(c.peso_pontos)} pts</span>}
                        </div>
                        {(c.regra || c.descricao) && <p className="text-[14px] text-on-surface-variant mt-0.5">{c.regra || c.descricao}</p>}
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => { setCriterioEdit(null); setBlocoNovo(b === SEM_BLOCO ? '' : b); setModal('criterio'); }} className="w-full p-2.5 rounded-2xl border border-dashed border-outline-variant text-xs font-bold text-on-surface-variant hover:text-primary">+ Item nesta etapa</button>
                </div>
              </div>
            );
          })}

          {/* Faltas e eliminação */}
          <div className="bg-error-container/30 border border-error/20 rounded-[2rem] p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-error text-[22px]">warning</span>
                <h3 className="text-[18px] text-on-error-container font-bold">Faltas Graves e Fatores de Eliminação Sumária</h3>
              </div>
              {!novaPen && <button type="button" onClick={() => setNovaPen({ tipo: 'desconto', descricao: '', pontos: '' })} className="text-xs font-bold text-error hover:underline shrink-0">+ Adicionar</button>}
            </div>
            <p className="text-body-md text-on-surface-variant mb-4">Condutas que descontam pontos ou eliminam, conforme o edital.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {penalidades.map((p) => (
                <div key={p.id} className="bg-surface-container-lowest p-3.5 rounded-2xl flex items-start gap-2.5 group">
                  <span className="material-symbols-outlined text-error text-[18px] mt-0.5">{p.tipo === 'desconto' ? 'remove_circle' : 'cancel'}</span>
                  <div className="flex-1">
                    <h4 className="text-label-sm font-label-sm text-error font-bold">{p.tipo === 'desconto' ? 'Penalidade / Desconto' : 'Eliminação Direta'}</h4>
                    <p className="text-[13px] text-on-surface-variant">{p.descricao}{p.tipo === 'desconto' && p.pontos ? <>: <strong>-{fmt(p.pontos)} pontos</strong> por infração</> : p.tipo === 'eliminacao' ? <>: <strong>eliminação</strong></> : null}</p>
                  </div>
                  <button type="button" onClick={() => removerPen(p)} className="opacity-0 group-hover:opacity-100 text-outline hover:text-error" aria-label="Excluir"><span className="material-symbols-outlined text-sm">delete</span></button>
                </div>
              ))}
              {penalidades.length === 0 && !novaPen && <p className="text-xs text-on-surface-variant md:col-span-2">Nenhuma penalidade cadastrada.</p>}
              {novaPen && (
                <div className="bg-surface-container-lowest p-3.5 rounded-2xl space-y-2 md:col-span-2">
                  <div className="flex gap-2 flex-wrap">
                    <select value={novaPen.tipo} onChange={(e) => setNovaPen({ ...novaPen, tipo: e.target.value as PenalidadeFase['tipo'] })} className="bg-surface-container-low border-0 rounded-full px-3 py-1.5 text-xs">
                      <option value="desconto">Desconto de pontos</option>
                      <option value="eliminacao">Eliminação direta</option>
                    </select>
                    {novaPen.tipo === 'desconto' && <input value={novaPen.pontos} onChange={(e) => setNovaPen({ ...novaPen, pontos: e.target.value })} placeholder="Pontos por infração" className="w-40 bg-surface-container-low border-0 rounded-full px-3 py-1.5 text-xs" />}
                  </div>
                  <input autoFocus value={novaPen.descricao} onChange={(e) => setNovaPen({ ...novaPen, descricao: e.target.value })} placeholder="Ex: Tocar cones ou derrubar balizador" className="w-full bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm" />
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setNovaPen(null)} className="px-3 py-1.5 text-xs font-bold text-on-surface-variant">Cancelar</button>
                    <button type="button" onClick={salvarPen} disabled={!novaPen.descricao.trim()} className="px-4 py-1.5 rounded-full bg-error text-on-error text-xs font-bold disabled:opacity-50">Salvar</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lateral */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          <div ref={formRef} className={`${CARD_ETAPA} p-6 scroll-mt-28`}>
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-surface-container">
              <span className="p-1 bg-primary-fixed text-primary rounded-lg"><span className="material-symbols-outlined text-[18px]">timer</span></span>
              <h3 className="text-[18px] text-on-surface font-bold">Registrar Simulado Técnico</h3>
            </div>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvarSimulado(); }}>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface font-bold mb-1.5">Tempo Cronometrado</label>
                <div className="flex items-center bg-surface-container-low px-3 py-2 rounded-2xl">
                  <span className="material-symbols-outlined text-outline text-[18px]">schedule</span>
                  <input value={tempo} onChange={(e) => setTempo(e.target.value)} placeholder="09:44" className="w-full bg-transparent border-none text-on-surface text-[16px] font-bold focus:ring-0 ml-2" type="text" />
                  <span className="text-label-sm font-label-sm text-outline">mm:ss</span>
                </div>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface font-bold mb-1.5">Faltas Cometidas</label>
                <div className="flex items-center justify-between bg-surface-container-low p-2 rounded-2xl">
                  <button type="button" onClick={() => setFaltas(Math.max(0, faltas - 1))} className="w-8 h-8 rounded-full bg-surface-container-high font-bold">-</button>
                  <span className="text-[16px] font-bold text-on-surface">{faltas} {faltas === 1 ? 'falta' : 'faltas'}{desconto ? ` (-${fmt(faltas * desconto)} pts)` : ''}</span>
                  <button type="button" onClick={() => setFaltas(faltas + 1)} className="w-8 h-8 rounded-full bg-surface-container-high font-bold">+</button>
                </div>
                {!desconto && <p className="text-[11px] text-outline mt-1">Cadastre uma penalidade de desconto para calcular os pontos perdidos.</p>}
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface font-bold mb-1.5">Módulo Avaliado</label>
                <select value={modulo} onChange={(e) => { setModulo(e.target.value); setBase(''); }} className="w-full bg-surface-container-low border-none rounded-2xl p-2.5 text-[14px] text-on-surface">
                  <option value="__completo__">Circuito completo (todo o barema)</option>
                  {blocos.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface font-bold mb-1.5">Pontos obtidos antes das faltas</label>
                <input value={base === '' ? String(baseSugerida).replace('.', ',') : base} onChange={(e) => setBase(e.target.value)} className="w-full bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm" />
                <p className="text-[11px] text-outline mt-1">Sugestão: soma dos itens marcados como dominados ({fmt(baseSugerida)} de {fmt(totalModulo)} pts).</p>
              </div>
              <div className="p-4 bg-primary-fixed/20 rounded-2xl border border-primary/20 text-center">
                <span className="text-label-sm font-label-sm text-on-primary-fixed-variant block">Pontuação Final Calculada</span>
                <div className="text-[32px] font-extrabold text-primary my-1">{fmt(pontosFinal)} <span className="text-sm font-semibold text-on-surface-variant">/ {fmt(totalModulo || null)}</span></div>
                {aprovadoSim != null ? (
                  <span className={`inline-flex items-center gap-1 text-label-sm font-label-sm font-bold ${aprovadoSim ? 'text-secondary' : 'text-error'}`}>
                    <span className="material-symbols-outlined text-[14px]">{aprovadoSim ? 'check_circle' : 'cancel'}</span> Status: {aprovadoSim ? 'APROVADO NO SIMULADO' : 'ABAIXO DO MÍNIMO'}
                  </span>
                ) : <span className="text-[11px] text-outline">Informe a pontuação mínima nas regras para ver o status.</span>}
              </div>
              <button type="submit" disabled={salvandoSim || totalModulo === 0} className="w-full py-3 rounded-full bg-primary text-on-primary text-label-sm font-label-sm font-bold shadow-md disabled:opacity-50">
                {salvandoSim ? 'Salvando...' : 'Salvar Resultado no Histórico'}
              </button>
            </form>
            {simulados.length > 0 && (
              <div className="mt-5 pt-4 border-t border-surface-container space-y-1.5">
                <p className="text-xs font-bold text-outline uppercase">Histórico</p>
                {simulados.slice(0, 6).map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 text-xs group">
                    <span className="text-on-surface-variant">{formatDate(s.data)} · {s.modulo}{s.tempo ? ` · ${s.tempo}` : ''}</span>
                    <span className="flex items-center gap-1">
                      <strong className={s.aprovado ? 'text-secondary' : s.aprovado === false ? 'text-error' : 'text-on-surface'}>{fmt(s.pontos)}{s.total ? `/${fmt(s.total)}` : ''}</strong>
                      <button type="button" onClick={() => removerSimulado(s)} className="opacity-0 group-hover:opacity-100 text-outline hover:text-error" aria-label="Excluir"><span className="material-symbols-outlined text-[14px]">delete</span></button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-secondary-fixed/30 rounded-[2rem] p-6 border border-secondary-fixed">
            <div className="flex items-center gap-2 mb-2">
              <span className="material-symbols-outlined text-secondary">tips_and_updates</span>
              <h4 className="text-[16px] text-on-secondary-fixed font-bold">Dica</h4>
            </div>
            <p className="text-[14px] text-on-secondary-fixed-variant leading-relaxed">
              Faça o checklist mental antes de iniciar a execução. Precisão nos itens do barema costuma pontuar mais do que velocidade — e cada falta desconta{desconto ? ` ${fmt(desconto)} pontos` : ''}.
            </p>
          </div>

          <ArquivosEtapa faseId={params.faseId} titulo="Documentação Anexa" dica="Manuais, modelos oficiais, barema (até 15MB)" />
        </aside>
      </div>

      {modal === 'regras' && (
        <ModalCampos titulo={`Regras do edital — ${nomeFase}`} onFechar={() => setModal(null)} onSalvar={salvarRegras}
          inicial={{ carater: config?.carater || '', descricao: config?.aviso_edital || '', nota_minima: texto(config, 'nota_minima'), tempo_limite: texto(config, 'tempo_limite') }}
          campos={[
            { chave: 'carater', rotulo: 'Caráter da fase', tipo: 'select', opcoes: CARATER_OPCOES },
            { chave: 'nota_minima', rotulo: 'Pontuação mínima', tipo: 'number', metade: true, placeholder: 'Ex: 60' },
            { chave: 'tempo_limite', rotulo: 'Tempo limite', metade: true, placeholder: 'Ex: 12 min' },
            { chave: 'descricao', rotulo: 'Descrição da prova no edital', tipo: 'textarea' },
            { chave: 'barema', rotulo: 'Barema oficial (arquivo)', tipo: 'file' },
          ]} />
      )}
      {modal === 'criterio' && (
        <ModalCampos titulo={criterioEdit ? 'Editar critério' : 'Novo critério do barema'} onFechar={() => { setModal(null); setCriterioEdit(null); }} onSalvar={salvarCriterio} onExcluir={criterioEdit ? excluirCriterio : undefined}
          inicial={{ nome: criterioEdit?.nome || '', bloco: criterioEdit?.bloco || blocoNovo, peso: criterioEdit?.peso_pontos != null ? String(criterioEdit.peso_pontos) : '', regra: criterioEdit?.regra || '', descricao: criterioEdit?.descricao || '' }}
          campos={[
            { chave: 'nome', rotulo: 'Item do barema', placeholder: 'Ex: Baliza em tempo controlado' },
            { chave: 'bloco', rotulo: 'Etapa avaliativa', metade: true, placeholder: 'Ex: Condução de viatura' },
            { chave: 'peso', rotulo: 'Peso (pontos)', tipo: 'number', metade: true },
            { chave: 'regra', rotulo: 'Como é avaliado', tipo: 'textarea' },
          ]} />
      )}
    </div>
  );
}
