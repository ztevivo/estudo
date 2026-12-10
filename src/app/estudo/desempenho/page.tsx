'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  getTentativasGerais,
  getEstatisticasTentativas,
  getEvolucaoDiariaGeral,
  getDesempenhoPorTopicoGeral,
  getTopicosParaFiltroGeral,
  getCargoById,
} from '@/lib/supabase/estudo';
import type { Tentativa, TipoTentativa } from '@/types/estudo';
import type { TopicoParaFiltro } from '@/lib/supabase/estudo';

const TIPO_INFO: Record<TipoTentativa, { label: string; emoji: string; bg: string; texto: string }> = {
  treino_avulso: { label: 'Treino avulso', emoji: '🎯', bg: 'bg-primary-container/40', texto: 'text-on-primary-container' },
  simulado_completo: { label: 'Simulado', emoji: '📋', bg: 'bg-secondary-container/50', texto: 'text-on-secondary-container' },
  duelo: { label: 'Duelo', emoji: '⚔️', bg: 'bg-tertiary-container/50', texto: 'text-on-tertiary-container' },
};

function formatarTempoTotal(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.round((segundos % 3600) / 60);
  if (h === 0) return `${m}min`;
  return `${h}h ${m}min`;
}

/** Desempenho geral — pedido em 14/set/2026: histórico
 *  completo de tentativas (não só por cargo) + evolução + acerto por
 *  matéria. Desenhado com o Google Stitch (2 versões) e implementado
 *  como híbrido: a estrutura de cards/filtro/gráfico/histórico é da
 *  versão mais fiel ao briefing; a árvore de acerto por tópico é da
 *  outra versão (também real). Descartado dessa segunda versão: a
 *  narrativa de "aguardando redação da banca FGV" e a recomendação
 *  automática do mascote — nenhuma das duas tem dado real por trás
 *  hoje, seriam informação inventada. */
export default function DesempenhoPage() {
  const [tentativas, setTentativas] = useState<Tentativa[]>([]);
  const [estatisticasPorTentativa, setEstatisticasPorTentativa] = useState<Record<string, { respondidas: number; corretas: number }>>({});
  const [evolucao, setEvolucao] = useState<{ data: string; respondidas: number; corretas: number }[]>([]);
  const [desempenhoTopico, setDesempenhoTopico] = useState<{ topicoId: string; respondidas: number; corretas: number }[]>([]);
  const [topicos, setTopicos] = useState<TopicoParaFiltro[]>([]);
  const [nomesCargos, setNomesCargos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  const [filtroTipo, setFiltroTipo] = useState<'todas' | TipoTentativa>('todas');
  const [filtroCargo, setFiltroCargo] = useState<string>('todos');

  const carregar = useCallback(async () => {
    const [tents, evo, desTopico, tps] = await Promise.all([
      getTentativasGerais(),
      getEvolucaoDiariaGeral(30),
      getDesempenhoPorTopicoGeral(),
      getTopicosParaFiltroGeral(),
    ]);
    setTentativas(tents);
    setEvolucao(evo);
    setDesempenhoTopico(desTopico);
    setTopicos(tps);

    const stats = await getEstatisticasTentativas(tents.map((t) => t.id));
    setEstatisticasPorTentativa(stats);

    const cargoIdsUnicos = Array.from(new Set(tents.map((t) => t.cargo_id).filter((id): id is string => !!id)));
    const cargos = await Promise.all(cargoIdsUnicos.map((id) => getCargoById(id)));
    const nomes: Record<string, string> = {};
    cargos.forEach((c) => {
      if (c) nomes[c.id] = c.nome_cargo;
    });
    setNomesCargos(nomes);

    setLoading(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const tentativasFiltradas = useMemo(() => {
    return tentativas.filter((t) => {
      if (filtroTipo !== 'todas' && t.tipo !== filtroTipo) return false;
      if (filtroCargo === 'avulso' && t.cargo_id) return false;
      if (filtroCargo !== 'todos' && filtroCargo !== 'avulso' && t.cargo_id !== filtroCargo) return false;
      return true;
    });
  }, [tentativas, filtroTipo, filtroCargo]);

  const totalQuestoesRespondidas = tentativasFiltradas.reduce((soma, t) => soma + (estatisticasPorTentativa[t.id]?.respondidas || 0), 0);
  const totalCorretas = tentativasFiltradas.reduce((soma, t) => soma + (estatisticasPorTentativa[t.id]?.corretas || 0), 0);
  const percentualGeral = totalQuestoesRespondidas > 0 ? Math.round((totalCorretas / totalQuestoesRespondidas) * 100) : null;
  const tempoTotalSegundos = tentativasFiltradas.reduce((soma, t) => soma + (t.tempo_total_segundos || 0), 0);

  const arvoreDesempenho = useMemo(() => {
    const desempenhoPorId = new Map(desempenhoTopico.map((d) => [d.topicoId, d]));
    const porId = new Map(topicos.map((t) => [t.id, t]));
    const grupos = new Map<string, { texto: string; filhos: { topico: TopicoParaFiltro; respondidas: number; corretas: number }[] }>();

    for (const t of topicos) {
      const d = desempenhoPorId.get(t.id);
      if (!d || d.respondidas === 0) continue;
      const disciplina = porId.get(t.disciplinaId);
      const chave = t.disciplinaId;
      if (!grupos.has(chave)) grupos.set(chave, { texto: disciplina?.texto || t.texto, filhos: [] });
      if (t.nivel > 2) grupos.get(chave)!.filhos.push({ topico: t, respondidas: d.respondidas, corretas: d.corretas });
    }
    return Array.from(grupos.values()).filter((g) => g.filhos.length > 0);
  }, [topicos, desempenhoTopico]);

  const maxEvolucao = Math.max(...evolucao.map((e) => (e.respondidas > 0 ? Math.round((e.corretas / e.respondidas) * 100) : 0)), 1);

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  return (
    <div className="pb-16 space-y-6">
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-headline font-extrabold text-2xl">Meu Desempenho</h1>
          <Link href="/estudo/questoes" className="text-primary text-sm font-bold flex items-center gap-1 ml-auto">
            <span className="material-symbols-outlined text-base">arrow_back</span> Banco de Questões
          </Link>
        </div>
        <p className="text-on-surface-variant mt-1">Acompanhe seu avanço consolidado em treinos, simulados e duelos.</p>
      </div>

      {tentativas.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-surface-container-low rounded-2xl border-2 border-dashed border-outline-variant space-y-3">
          <span className="material-symbols-outlined text-6xl text-outline">insights</span>
          <p className="font-headline font-bold text-outline text-center px-6">Nenhum treino/simulado registrado ainda.</p>
          <Link href="/estudo/questoes" className="bg-primary text-on-primary px-5 py-2.5 rounded-full text-sm font-bold">
            Ir pro Banco de Questões
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/20 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase text-on-surface-variant">Total de Tentativas</span>
                <div className="w-9 h-9 rounded-full bg-primary-container/70 text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">replay</span>
                </div>
              </div>
              <div className="text-3xl font-extrabold">{tentativasFiltradas.length}</div>
              <p className="text-xs text-on-surface-variant mt-1">tentativas realizadas</p>
            </div>
            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/20 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase text-on-surface-variant">Questões Respondidas</span>
                <div className="w-9 h-9 rounded-full bg-secondary-container/70 text-secondary flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">quiz</span>
                </div>
              </div>
              <div className="text-3xl font-extrabold">{totalQuestoesRespondidas}</div>
              <p className="text-xs text-on-surface-variant mt-1">questões no total</p>
            </div>
            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/20 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase text-on-surface-variant">% de Acerto Geral</span>
                <div className="w-9 h-9 rounded-full bg-secondary-container text-secondary flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">task_alt</span>
                </div>
              </div>
              <div className="text-3xl font-extrabold text-secondary">{percentualGeral !== null ? `${percentualGeral}%` : '—'}</div>
              <p className="text-xs text-on-surface-variant mt-1">
                {percentualGeral !== null ? `${totalCorretas} acertos / ${totalQuestoesRespondidas} respondidas` : 'sem dado ainda'}
              </p>
            </div>
            <div className="bg-surface-container-lowest rounded-2xl p-5 border border-outline-variant/20 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase text-on-surface-variant">Tempo Total Dedicado</span>
                <div className="w-9 h-9 rounded-full bg-tertiary-container/70 text-tertiary flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">schedule</span>
                </div>
              </div>
              <div className="text-3xl font-extrabold text-tertiary">{formatarTempoTotal(tempoTotalSegundos)}</div>
              <p className="text-xs text-on-surface-variant mt-1">soma dos tempos gastos</p>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
              {(['todas', 'treino_avulso', 'simulado_completo', 'duelo'] as const).map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => setFiltroTipo(tipo)}
                  className={`px-4 py-2 rounded-full font-bold text-xs whitespace-nowrap transition-colors ${filtroTipo === tipo ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant'}`}
                >
                  {tipo === 'todas' ? 'Todas as tentativas' : TIPO_INFO[tipo].label + 's'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-bold text-on-surface-variant whitespace-nowrap">Por cargo:</label>
              <select value={filtroCargo} onChange={(e) => setFiltroCargo(e.target.value)} className="bg-surface-container-low border border-outline-variant/40 rounded-full px-3 py-1.5 text-sm">
                <option value="todos">Todos os cargos</option>
                <option value="avulso">Sem vínculo (avulso)</option>
                {Object.entries(nomesCargos).map(([id, nome]) => (
                  <option key={id} value={id}>
                    {nome}
                  </option>
                ))}
              </select>
              <span className="px-3 py-1 bg-surface-container-low text-on-surface-variant text-xs font-bold rounded-full whitespace-nowrap">{tentativasFiltradas.length} tentativa(s)</span>
            </div>
          </div>

          {evolucao.length > 0 && (
            <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/20 shadow-sm space-y-4">
              <div>
                <h2 className="font-headline font-bold text-lg">Evolução da Taxa de Acerto (últimos 30 dias)</h2>
                <p className="text-xs text-on-surface-variant">Calculado só nos dias em que houve pelo menos uma resposta registrada.</p>
              </div>
              <div className="flex items-end gap-2 h-48 overflow-x-auto pb-2">
                {evolucao.map((e) => {
                  const pct = e.respondidas > 0 ? Math.round((e.corretas / e.respondidas) * 100) : 0;
                  return (
                    <div key={e.data} className="flex flex-col items-center justify-end h-full min-w-[36px] shrink-0" title={`${e.data}: ${pct}% (${e.corretas}/${e.respondidas})`}>
                      <span className="text-[10px] font-bold text-secondary mb-1">{pct}%</span>
                      <div className="w-6 bg-secondary-container rounded-t-lg" style={{ height: `${(pct / maxEvolucao) * 100}%`, minHeight: 4 }} />
                      <span className="text-[10px] text-on-surface-variant mt-1 whitespace-nowrap">
                        {e.data.slice(8, 10)}/{e.data.slice(5, 7)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {arvoreDesempenho.length > 0 && (
            <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/20 shadow-sm space-y-4">
              <h2 className="font-headline font-bold text-lg">Desempenho por Matéria e Tópico</h2>
              <div className="space-y-3">
                {arvoreDesempenho.map((g, i) => (
                  <div key={i} className="border border-outline-variant/20 rounded-xl overflow-hidden">
                    <div className="bg-surface-container-low p-3 font-bold text-sm">{g.texto}</div>
                    <div className="p-3 space-y-2">
                      {g.filhos.map((f, j) => {
                        const pct = Math.round((f.corretas / f.respondidas) * 100);
                        return (
                          <div key={j} className="flex items-center justify-between gap-3 text-sm">
                            <span className="flex-1 min-w-0 truncate">
                              {f.topico.texto} <span className="text-xs text-on-surface-variant">({f.respondidas} questões)</span>
                            </span>
                            <div className="w-24 bg-surface-container-low h-1.5 rounded-full overflow-hidden shrink-0">
                              <div className="bg-primary h-full rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="font-bold w-10 text-right shrink-0">{pct}%</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="font-headline font-bold text-lg">Histórico de Tentativas</h2>
            {tentativasFiltradas.map((t) => {
              const info = TIPO_INFO[t.tipo];
              const stats = estatisticasPorTentativa[t.id];
              const pct = stats && stats.respondidas > 0 ? Math.round((stats.corretas / stats.respondidas) * 100) : null;
              return (
                <div key={t.id} className="bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-surface-container-low mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-3 py-1 rounded-full text-xs font-bold ${info.bg} ${info.texto}`}>
                        {info.emoji} {info.label}
                        {t.cargo_id && nomesCargos[t.cargo_id] ? ` · ${nomesCargos[t.cargo_id]}` : ''}
                      </span>
                    </div>
                    <span className="text-xs text-on-surface-variant">{new Date(t.iniciado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                    <span>
                      {stats ? `${stats.respondidas} questões` : 'sem respostas'}
                      {pct !== null && (
                        <>
                          {' · '}
                          <strong className="text-primary">
                            {stats!.corretas} acertos ({pct}%)
                          </strong>
                        </>
                      )}
                      {t.tempo_total_segundos ? ` · ${formatarTempoTotal(t.tempo_total_segundos)}` : ''}
                    </span>
                    {!t.finalizado_em && <span className="text-xs text-outline italic">Não finalizada</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
