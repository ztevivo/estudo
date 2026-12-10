'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BadgeEstudo } from '@/components/estudo/BadgeEstudo';
import {
  getBancoQuestoes,
  getTopicosParaFiltroGeral,
  getConcursos,
  getCorrespondenciasDuplicidade,
  getReportesErro,
  getReportesRecebidos,
  atualizarStatusReporte,
} from '@/lib/supabase/estudo';
import type { QuestaoDoBanco, TopicoParaFiltro, CorrespondenciaDuplicidade, QuestaoReporteComContexto } from '@/lib/supabase/estudo';
import type { Concurso, StatusReporteQuestao } from '@/types/estudo';
import { formatDate } from '@/lib/utils/format';

/** Análise de Recorrência — pedido em 14/set/2026 (item 3
 *  da lista original), desenhado com o Google Stitch e implementado
 *  em 16/set/2026 usando só dado real do próprio acervo do usuário:
 *  nenhuma frequência esperada, nenhuma previsão — só o que já foi
 *  cadastrado. "Ano" não é campo próprio no sistema — é derivado da
 *  data de publicação do edital do concurso; concursos sem essa data
 *  entram na categoria "Ano não informado", nunca inventada. */
const TIPO_REPORTE_LABEL: Record<string, string> = {
  gabarito_incorreto: 'Gabarito incorreto',
  erro_digitacao: 'Erro de digitação',
  imagem_quebrada: 'Imagem quebrada',
  outro: 'Outro',
};

const STATUS_REPORTE_INFO: Record<string, { label: string; bg: string }> = {
  pendente: { label: 'Pendente', bg: 'bg-error-container/40 text-on-error-container' },
  revisado: { label: 'Revisado', bg: 'bg-tertiary-container/50 text-on-tertiary-container' },
  resolvido: { label: 'Resolvido', bg: 'bg-secondary-container/50 text-on-secondary-container' },
};

export default function AnaliseRecorrenciaPage() {
  const [questoes, setQuestoes] = useState<QuestaoDoBanco[]>([]);
  const [topicos, setTopicos] = useState<TopicoParaFiltro[]>([]);
  const [concursos, setConcursos] = useState<Concurso[]>([]);
  const [correspondencias, setCorrespondencias] = useState<Record<string, CorrespondenciaDuplicidade[]>>({});
  const [questoesComReportePendente, setQuestoesComReportePendente] = useState<Set<string>>(new Set());
  const [somenteReportadas, setSomenteReportadas] = useState(false);
  // Pedido em 17/set/2026: /admin é restrito só a quem tem
  // isAdmin — um usuário comum que compartilha questões nunca chegaria
  // lá pra ver reportes recebidos. Essa tela (aberta pra qualquer
  // usuário) é o lugar certo pra mostrar isso.
  const [reportesRecebidos, setReportesRecebidos] = useState<QuestaoReporteComContexto[]>([]);
  const [loading, setLoading] = useState(true);

  const [filtroConcursoId, setFiltroConcursoId] = useState('todos');
  const [filtroAno, setFiltroAno] = useState('todos');
  const [filtroBanca, setFiltroBanca] = useState('todas');
  const [filtroMateriaId, setFiltroMateriaId] = useState('todas');
  const [filtroAssuntoId, setFiltroAssuntoId] = useState('todos');
  const [somenteDuplicadas, setSomenteDuplicadas] = useState(false);
  const [somenteRecorrentes, setSomenteRecorrentes] = useState(false);
  const [assuntoSelecionado, setAssuntoSelecionado] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [qs, tps, cs, dups, reportes, recebidos] = await Promise.all([
      getBancoQuestoes(),
      getTopicosParaFiltroGeral(),
      getConcursos(),
      getCorrespondenciasDuplicidade(),
      getReportesErro(),
      getReportesRecebidos(),
    ]);
    setQuestoes(qs);
    setTopicos(tps);
    setConcursos(cs);
    setCorrespondencias(dups);
    setQuestoesComReportePendente(new Set(reportes.filter((r) => r.status === 'pendente').map((r) => r.questao_id)));
    setReportesRecebidos(recebidos);
    setLoading(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const anoPorConcurso = useMemo(() => {
    const mapa = new Map<string, number | null>();
    concursos.forEach((c) => mapa.set(c.id, c.data_publicacao_edital ? parseInt(c.data_publicacao_edital.slice(0, 4), 10) : null));
    return mapa;
  }, [concursos]);

  const topicoPorId = useMemo(() => new Map(topicos.map((t) => [t.id, t])), [topicos]);

  const anosDisponiveis = useMemo(() => Array.from(new Set(Array.from(anoPorConcurso.values()).filter((a): a is number => a !== null))).sort((a, b) => b - a), [anoPorConcurso]);
  const bancasDisponiveis = useMemo(() => Array.from(new Set(questoes.map((q) => q.banca).filter((b): b is string => !!b))), [questoes]);
  const materiasDisponiveis = useMemo(() => topicos.filter((t) => t.nivel === 2).map((t) => [t.id, t.texto] as const), [topicos]);
  const assuntosDaMateria = useMemo(() => {
    if (filtroMateriaId === 'todas') return [];
    return topicos.filter((t) => t.nivel > 2 && t.disciplinaId === filtroMateriaId);
  }, [topicos, filtroMateriaId]);

  const questoesFiltradas = useMemo(() => {
    return questoes.filter((q) => {
      if (filtroConcursoId !== 'todos' && q.concursoId !== filtroConcursoId) return false;
      if (filtroBanca !== 'todas' && q.banca !== filtroBanca) return false;
      if (filtroAno !== 'todos') {
        const ano = q.concursoId ? anoPorConcurso.get(q.concursoId) : null;
        if (filtroAno === 'nao-informado' ? ano !== null : String(ano) !== filtroAno) return false;
      }
      if (filtroMateriaId !== 'todas' && !q.topicoIds.some((t) => (topicoPorId.get(t)?.disciplinaId || t) === filtroMateriaId)) return false;
      if (filtroAssuntoId !== 'todos' && !q.topicoIds.includes(filtroAssuntoId)) return false;
      const corresp = correspondencias[q.id];
      if (somenteDuplicadas && !(corresp && corresp.some((c) => c.classificacao === 'duplicada'))) return false;
      if (somenteRecorrentes && !(corresp && corresp.length > 0)) return false;
      if (somenteReportadas && !questoesComReportePendente.has(q.id)) return false;
      return true;
    });
  }, [questoes, filtroConcursoId, filtroBanca, filtroAno, filtroMateriaId, filtroAssuntoId, somenteDuplicadas, somenteRecorrentes, somenteReportadas, questoesComReportePendente, anoPorConcurso, topicoPorId, correspondencias]);

  const rankingAssuntos = useMemo(() => {
    const contagem = new Map<string, number>();
    questoesFiltradas.forEach((q) => {
      q.topicoIds.forEach((t) => {
        const topico = topicoPorId.get(t);
        if (topico && topico.nivel > 2) contagem.set(t, (contagem.get(t) || 0) + 1);
      });
    });
    return Array.from(contagem.entries())
      .map(([id, qtd]) => ({ id, texto: topicoPorId.get(id)?.texto || '', qtd }))
      .sort((a, b) => b.qtd - a.qtd)
      .slice(0, 15);
  }, [questoesFiltradas, topicoPorId]);

  const totalFiltrado = questoesFiltradas.length;

  const questoesDoAssunto = useMemo(() => {
    if (!assuntoSelecionado) return [];
    return questoesFiltradas.filter((q) => q.topicoIds.includes(assuntoSelecionado));
  }, [questoesFiltradas, assuntoSelecionado]);

  const distribuicaoPorBanca = useMemo(() => {
    const mapa = new Map<string, number>();
    questoesDoAssunto.forEach((q) => {
      const chave = q.banca || 'Sem banca informada';
      mapa.set(chave, (mapa.get(chave) || 0) + 1);
    });
    return Array.from(mapa.entries())
      .map(([banca, qtd]) => ({ banca, qtd }))
      .sort((a, b) => b.qtd - a.qtd);
  }, [questoesDoAssunto]);

  const linhaDoTempo = useMemo(() => {
    const mapa = new Map<string, { concursoNome: string; banca: string | null; qtd: number }[]>();
    questoesDoAssunto.forEach((q) => {
      const ano = q.concursoId ? anoPorConcurso.get(q.concursoId) : null;
      const chaveAno = ano !== null && ano !== undefined ? String(ano) : 'nao-informado';
      if (!mapa.has(chaveAno)) mapa.set(chaveAno, []);
      const lista = mapa.get(chaveAno)!;
      const existente = lista.find((l) => l.concursoNome === (q.concursoNome || 'Avulsa'));
      if (existente) existente.qtd++;
      else lista.push({ concursoNome: q.concursoNome || 'Avulsa', banca: q.banca, qtd: 1 });
    });
    return Array.from(mapa.entries()).sort((a, b) => (a[0] === 'nao-informado' ? 1 : b[0] === 'nao-informado' ? -1 : b[0].localeCompare(a[0])));
  }, [questoesDoAssunto, anoPorConcurso]);

  async function handleAtualizarStatusRecebido(id: string, status: StatusReporteQuestao) {
    try {
      await atualizarStatusReporte(id, status);
      setReportesRecebidos((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    } catch {
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  function limparFiltros() {
    setFiltroConcursoId('todos');
    setFiltroAno('todos');
    setFiltroBanca('todas');
    setFiltroMateriaId('todas');
    setFiltroAssuntoId('todos');
    setSomenteDuplicadas(false);
    setSomenteRecorrentes(false);
    setAssuntoSelecionado(null);
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  return (
    <div className="pb-16 space-y-6">
      <div>
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-headline font-extrabold text-2xl">Análise de Recorrência</h1>
          <Link href="/estudo/questoes" className="text-primary text-sm font-bold flex items-center gap-1 ml-auto">
            <span className="material-symbols-outlined text-base">arrow_back</span> Banco de Questões
          </Link>
        </div>
        <p className="text-on-surface-variant mt-1">Panorama baseado só nas provas e questões que você já cadastrou — sem projeção nem estimativa.</p>
      </div>

      {/* Reportes recebidos no Acervo Compartilhado — pedido por
          o dono em 17/set/2026: precisa ficar aberto pra qualquer
          usuário, não só quem tem acesso ao /admin. */}
      {reportesRecebidos.length > 0 && (
        <div className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-3">
          <h2 className="font-headline font-bold text-lg flex items-center gap-2">
            <span className="material-symbols-outlined text-error">flag</span> Reportes Recebidos no Acervo Compartilhado
          </h2>
          <p className="text-xs text-on-surface-variant">
            Alguém incorporou uma questão sua e reportou um problema nela. Nenhum dado pessoal ou de desempenho de quem reportou é exibido — só o problema na questão original.
          </p>
          <div className="space-y-2">
            {reportesRecebidos.map((r) => (
              <div key={r.id} className="bg-surface-container-low rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-outline bg-surface-container-lowest px-2 py-0.5 rounded-full">Q-{r.questaoNumeroSequencial}</span>
                    <span className="text-xs font-bold bg-primary-container/40 text-on-primary-container px-2.5 py-0.5 rounded-full">{TIPO_REPORTE_LABEL[r.tipo] || r.tipo}</span>
                    <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${STATUS_REPORTE_INFO[r.status]?.bg}`}>{STATUS_REPORTE_INFO[r.status]?.label}</span>
                  </div>
                  <span className="text-xs text-on-surface-variant">{formatDate(r.created_at)}</span>
                </div>
                <p className="text-sm line-clamp-2">{r.questaoEnunciado}</p>
                {r.descricao && <p className="text-xs text-on-surface-variant bg-surface-container-lowest rounded-lg p-2">{r.descricao}</p>}
                <div className="flex items-center gap-2">
                  {r.questao_origem_id && (
                    <Link href={`/estudo/questoes/${r.questao_origem_id}/editar`} className="text-xs font-bold text-primary flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm">edit</span> Editar questão
                    </Link>
                  )}
                  <select
                    value={r.status}
                    onChange={(e) => handleAtualizarStatusRecebido(r.id, e.target.value as StatusReporteQuestao)}
                    className="ml-auto text-xs bg-surface-container-lowest border border-outline-variant/30 rounded-full px-3 py-1.5 font-bold"
                  >
                    <option value="pendente">Pendente</option>
                    <option value="revisado">Revisado</option>
                    <option value="resolvido">Resolvido</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {questoes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-surface-container-low rounded-2xl border-2 border-dashed border-outline-variant space-y-3">
          <span className="material-symbols-outlined text-6xl text-outline">query_stats</span>
          <p className="font-headline font-bold text-outline text-center px-6">A análise fica disponível conforme você importa mais provas e questões.</p>
        </div>
      ) : (
        <>
          <div className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-headline font-bold flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">filter_alt</span> Filtros
              </h2>
              <button type="button" onClick={limparFiltros} className="text-xs font-bold text-on-surface-variant bg-surface-container px-3 py-1 rounded-full">
                Restaurar filtros
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              <select value={filtroConcursoId} onChange={(e) => setFiltroConcursoId(e.target.value)} className="bg-surface-container-low rounded-full px-3 py-2 text-xs font-bold">
                <option value="todos">Todos os concursos</option>
                {concursos.map((c) => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
              <select value={filtroAno} onChange={(e) => setFiltroAno(e.target.value)} className="bg-surface-container-low rounded-full px-3 py-2 text-xs font-bold">
                <option value="todos">Todos os anos</option>
                {anosDisponiveis.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
                <option value="nao-informado">Ano não informado</option>
              </select>
              <select value={filtroBanca} onChange={(e) => setFiltroBanca(e.target.value)} className="bg-surface-container-low rounded-full px-3 py-2 text-xs font-bold">
                <option value="todas">Todas as bancas</option>
                {bancasDisponiveis.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              <select value={filtroMateriaId} onChange={(e) => { setFiltroMateriaId(e.target.value); setFiltroAssuntoId('todos'); }} className="bg-surface-container-low rounded-full px-3 py-2 text-xs font-bold">
                <option value="todas">Todas as matérias</option>
                {materiasDisponiveis.map(([id, texto]) => (
                  <option key={id} value={id}>{texto}</option>
                ))}
              </select>
              <select value={filtroAssuntoId} onChange={(e) => setFiltroAssuntoId(e.target.value)} disabled={filtroMateriaId === 'todas'} className="bg-surface-container-low rounded-full px-3 py-2 text-xs font-bold disabled:opacity-50">
                <option value="todos">Todos os assuntos</option>
                {assuntosDaMateria.map((a) => (
                  <option key={a.id} value={a.id}>{a.texto}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={() => setSomenteRecorrentes((v) => !v)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${somenteRecorrentes ? 'bg-tertiary-container/60 text-on-tertiary-container' : 'bg-surface-container-low text-on-surface-variant'}`}>
                Só recorrentes
              </button>
              <button type="button" onClick={() => setSomenteDuplicadas((v) => !v)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${somenteDuplicadas ? 'bg-[#ffd9d0] text-[#8a3a24]' : 'bg-surface-container-low text-on-surface-variant'}`}>
                Só duplicadas
              </button>
              {questoesComReportePendente.size > 0 && (
                <button type="button" onClick={() => setSomenteReportadas((v) => !v)} className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 ${somenteReportadas ? 'bg-error-container/40 text-on-error-container' : 'bg-surface-container-low text-on-surface-variant'}`}>
                  <span className="material-symbols-outlined text-sm">flag</span> Marcadas pra revisão ({questoesComReportePendente.size})
                </button>
              )}
              <span className="text-xs text-on-surface-variant ml-auto">{totalFiltrado} questão(ões) no filtro atual</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-3">
              <h2 className="font-headline font-bold text-lg">Ranking de Assuntos</h2>
              <p className="text-xs text-on-surface-variant">Clique num assunto para ver a distribuição por banca e a linha do tempo.</p>
              {rankingAssuntos.length === 0 ? (
                <p className="text-sm text-on-surface-variant py-6 text-center">Nenhum assunto com questão marcada nesse filtro.</p>
              ) : (
                <div className="space-y-2">
                  {rankingAssuntos.map((r, i) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAssuntoSelecionado(r.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${assuntoSelecionado === r.id ? 'bg-primary-fixed/40 border-primary' : 'bg-surface-container-low border-transparent hover:border-outline-variant'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-sm font-bold">
                          <span className="w-6 h-6 rounded-full bg-surface-container-high flex items-center justify-center text-xs shrink-0">{i + 1}</span>
                          {r.texto}
                        </span>
                        <span className="text-sm font-bold text-primary shrink-0">{r.qtd}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <div className="lg:col-span-7 space-y-6">
              {!assuntoSelecionado ? (
                <div className="bg-surface-container-lowest rounded-xl p-8 border border-outline-variant/20 text-center text-on-surface-variant text-sm">
                  Selecione um assunto no ranking pra ver o detalhamento.
                </div>
              ) : (
                <>
                  <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-3">
                    <h2 className="font-headline font-bold text-lg">Distribuição por Banca</h2>
                    <p className="text-xs text-on-surface-variant">
                      Assunto: <strong className="text-primary">{topicoPorId.get(assuntoSelecionado)?.texto}</strong> ({questoesDoAssunto.length} questões)
                    </p>
                    <div className="space-y-2">
                      {distribuicaoPorBanca.map((b) => {
                        const pct = questoesDoAssunto.length > 0 ? Math.round((b.qtd / questoesDoAssunto.length) * 100) : 0;
                        return (
                          <div key={b.banca} className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="font-bold">{b.banca}</span>
                              <span className="text-on-surface-variant">{b.qtd} questão(ões) ({pct}%)</span>
                            </div>
                            <div className="w-full bg-surface-container-low h-2 rounded-full overflow-hidden">
                              <div className="bg-primary h-full rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-3">
                    <h2 className="font-headline font-bold text-lg">Linha do Tempo</h2>
                    <div className="space-y-3">
                      {linhaDoTempo.map(([ano, concursosDoAno]) => (
                        <div key={ano} className={`rounded-lg p-3 ${ano === 'nao-informado' ? 'border border-dashed border-outline-variant' : 'bg-surface-container-low'}`}>
                          <span className="font-bold text-sm">{ano === 'nao-informado' ? 'Ano não informado' : ano}</span>
                          <div className="space-y-1 mt-1.5">
                            {concursosDoAno.map((c, i) => (
                              <div key={i} className="flex justify-between text-xs text-on-surface-variant">
                                <span>{c.concursoNome}{c.banca ? ` — Banca ${c.banca}` : ''}</span>
                                <span className="font-bold">{c.qtd} questão(ões)</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="bg-surface-container-lowest rounded-xl p-5 border border-outline-variant/20 space-y-3">
                    <h2 className="font-headline font-bold text-lg">Questões desse Assunto</h2>
                    <div className="space-y-2 max-h-96 overflow-y-auto">
                      {questoesDoAssunto.map((q) => {
                        const corresp = correspondencias[q.id];
                        return (
                          <Link key={q.id} href={`/estudo/questoes/${q.id}/editar`} className="block bg-surface-container-low rounded-lg p-3 hover:bg-surface-container transition-colors">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-xs font-bold text-outline bg-surface-container-lowest px-2 py-0.5 rounded-full">Q-{q.numero_sequencial}</span>
                              {q.banca && <BadgeEstudo variante="info">{q.banca}</BadgeEstudo>}
                              {corresp && corresp.length > 0 && (
                                <BadgeEstudo variante={corresp.some((c) => c.classificacao === 'duplicada') ? 'perigo' : 'atencao'}>
                                  {corresp.some((c) => c.classificacao === 'duplicada') ? 'Duplicada' : 'Possível duplicada'}
                                </BadgeEstudo>
                              )}
                              {questoesComReportePendente.has(q.id) && <BadgeEstudo variante="perigo" icon="flag">Marcada pra revisão</BadgeEstudo>}
                            </div>
                            <p className="text-xs line-clamp-2">{q.enunciado}</p>
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
