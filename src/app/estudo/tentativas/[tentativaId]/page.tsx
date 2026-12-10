'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { ReportarErroModal } from '@/components/estudo/ReportarErroModal';
import {
  getTentativaById,
  getQuestoesPorIds,
  getAlternativasPorQuestaoIds,
  getRespostasDaTentativa,
  registrarResposta,
  finalizarTentativa,
  getAnaliseTempoPorMateria,
} from '@/lib/supabase/estudo';
import type { AnaliseTempoMateria } from '@/lib/supabase/estudo';
import type { Questao, QuestaoAlternativa, Tentativa, TentativaResposta } from '@/types/estudo';

import TextoQuestao from '@/components/estudo/TextoQuestao';
const CONFETTI_COLORS = ['#ffd8e7', '#ffcce1', '#cbe8eb', '#e9ddfd', '#7a5365', '#afcccf'];

const FRASES_INCENTIVO = [
  'Você está indo muito bem! Respira fundo e continua.',
  'Cada questão é um passo a mais rumo à aprovação.',
  'Leia com calma — a resposta geralmente está nos detalhes.',
  'Confia no que você já estudou até aqui!',
];

interface ConfettiPiece {
  id: number;
  left: number;
  duration: number;
  color: string;
  size: number;
  rounded: boolean;
}

function useConfetti(active: boolean) {
  const [pieces, setPieces] = useState<ConfettiPiece[]>([]);
  useEffect(() => {
    if (!active) return;
    let nextId = 0;
    const pecas: ConfettiPiece[] = Array.from({ length: 60 }).map(() => ({
      id: nextId++,
      left: Math.random() * 100,
      duration: 2 + Math.random() * 2.5,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
      size: Math.random() > 0.5 ? 10 : 6,
      rounded: Math.random() > 0.5,
    }));
    setPieces(pecas);
    const limpar = setTimeout(() => setPieces([]), 5000);
    return () => clearTimeout(limpar);
  }, [active]);
  return pieces;
}

function formatarTempo(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60).toString().padStart(2, '0');
  const s = (segundos % 60).toString().padStart(2, '0');
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

/** Responder um treino AVULSO (sem cargo vinculado) — mesma experiência
 *  visual da tela de tentativa por cargo (confete, mascote, anel de
 *  progresso, revisão pós-treino), mas sem depender de nenhum
 *  concurso/cargo. Ajustado em 14/set/2026 depois de comparar com o
 *  design do Google Stitch: gabarito só é revelado DEPOIS de confirmar
 *  a resposta (não no clique da alternativa), e a tela de resultado
 *  ganhou a seção "Revisão das Questões" com filtro por status.
 *  Deixado de fora de propósito (fabricado ou funcionalidade nova, sem
 *  dado real hoje): "meta atingida", citação de artigo de lei, atalhos
 *  de teclado, "Salvar nas Anotações", autoavaliação de discursiva com
 *  2 botões, e "Refazer Erros deste Treino". */
export default function ResolverTentativaAvulsaPage({ params }: { params: { tentativaId: string } }) {
  const [tentativa, setTentativa] = useState<Tentativa | null>(null);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [alternativasPorQuestao, setAlternativasPorQuestao] = useState<Record<string, QuestaoAlternativa[]>>({});
  const [loading, setLoading] = useState(true);

  const [indice, setIndice] = useState(0);
  const [respostaLetra, setRespostaLetra] = useState<string | null>(null);
  const [alternativasEliminadas, setAlternativasEliminadas] = useState<Set<string>>(new Set());
  const [modalReportarAberto, setModalReportarAberto] = useState(false);
  const [discursivaRespondida, setDiscursivaRespondida] = useState(false);
  const [mostrarGabaritoDiscursiva, setMostrarGabaritoDiscursiva] = useState(false);
  const [confirmada, setConfirmada] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [frase, setFrase] = useState(FRASES_INCENTIVO[0]);
  const inicioQuestaoRef = useRef<number>(Date.now());
  const inicioTentativaRef = useRef<number>(Date.now());

  const [sessaoCorretas, setSessaoCorretas] = useState(0);
  const [sessaoErradas, setSessaoErradas] = useState(0);

  const [finalizado, setFinalizado] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [respostasFinais, setRespostasFinais] = useState<TentativaResposta[]>([]);
  const [analiseTempo, setAnaliseTempo] = useState<{ porMateria: AnaliseTempoMateria[]; mediaGeralSegundos: number }>({ porMateria: [], mediaGeralSegundos: 0 });
  const [filtroRevisao, setFiltroRevisao] = useState<'todas' | 'acertos' | 'erros' | 'discursivas'>('todas');
  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());

  const corretasCalc = respostasFinais.filter((r) => r.correta === true).length;
  const erradasCalc = respostasFinais.filter((r) => r.correta === false).length;
  const avaliaveisCalc = corretasCalc + erradasCalc;
  const percentualCalc = avaliaveisCalc > 0 ? Math.round((corretasCalc / avaliaveisCalc) * 100) : null;
  const foiBem = finalizado && percentualCalc !== null && percentualCalc >= 70;
  const confettiPieces = useConfetti(foiBem);

  const carregar = useCallback(async () => {
    const t = await getTentativaById(params.tentativaId);
    if (!t) {
      setLoading(false);
      return;
    }
    setTentativa(t);
    const questaoIds = (t.filtros_aplicados as { questao_ids?: string[] })?.questao_ids || [];
    const [qs, alts] = await Promise.all([getQuestoesPorIds(questaoIds), getAlternativasPorQuestaoIds(questaoIds)]);
    const porId = new Map(qs.map((q) => [q.id, q]));
    setQuestoes(questaoIds.map((id) => porId.get(id)).filter((q): q is Questao => !!q));
    setAlternativasPorQuestao(alts);
    setLoading(false);
    inicioTentativaRef.current = Date.now();
    inicioQuestaoRef.current = Date.now();
  }, [params.tentativaId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    setFrase(FRASES_INCENTIVO[Math.floor(Math.random() * FRASES_INCENTIVO.length)]);
  }, [indice]);

  const questaoAtual = questoes[indice];
  // Desligado por padrão — pedido em 16/set/2026: só
  // revela certo/errado na hora se o usuário ligou essa opção ao
  // montar o treino/simulado.
  const mostrarFeedbackImediato = (tentativa?.filtros_aplicados as { mostrar_feedback_imediato?: boolean } | null)?.mostrar_feedback_imediato ?? false;
  const alternativas = questaoAtual ? alternativasPorQuestao[questaoAtual.id] || [] : [];
  const ultimaQuestao = indice === questoes.length - 1;

  // Confirma a resposta escolhida — SÓ AQUI o gabarito é revelado
  // (não no clique da alternativa), igual ao padrão já usado na tela
  // de tentativa por cargo e confirmado no design do Stitch.
  async function handleConfirmar() {
    if (!questaoAtual || salvando) return;
    setSalvando(true);
    const tempoGasto = Math.round((Date.now() - inicioQuestaoRef.current) / 1000);
    let correta: boolean | null = null;
    if (questaoAtual.tipo !== 'discursiva') {
      correta = respostaLetra ? alternativas.find((a) => a.letra === respostaLetra)?.correta ?? false : false;
    }
    try {
      await registrarResposta(tentativa!.id, questaoAtual.id, questaoAtual.tipo === 'discursiva' ? null : respostaLetra, correta, tempoGasto);
      if (correta === true) setSessaoCorretas((c) => c + 1);
      if (correta === false) setSessaoErradas((e) => e + 1);
      if (mostrarFeedbackImediato) {
        setConfirmada(true);
      } else {
        // Sem o feedback imediato ligado, salva e já avança — sem
        // revelar certo/errado agora (só no resultado final).
        irParaProxima();
      }
    } catch {
      alert('Não deu pra salvar a resposta agora. Tenta de novo.');
    } finally {
      setSalvando(false);
    }
  }

  function irParaProxima() {
    setRespostaLetra(null);
    setDiscursivaRespondida(false);
    setMostrarGabaritoDiscursiva(false);
    setConfirmada(false);
    setAlternativasEliminadas(new Set());
    inicioQuestaoRef.current = Date.now();
    if (indice + 1 < questoes.length) setIndice((i) => i + 1);
    else handleFinalizar();
  }

  function handlePular() {
    setRespostaLetra(null);
    setDiscursivaRespondida(false);
    setMostrarGabaritoDiscursiva(false);
    setConfirmada(false);
    setAlternativasEliminadas(new Set());
    inicioQuestaoRef.current = Date.now();
    if (ultimaQuestao) handleFinalizar();
    else setIndice((i) => i + 1);
  }

  function handleVoltar() {
    if (indice === 0) return;
    setRespostaLetra(null);
    setDiscursivaRespondida(false);
    setMostrarGabaritoDiscursiva(false);
    setConfirmada(false);
    setAlternativasEliminadas(new Set());
    setIndice((i) => i - 1);
  }

  function toggleEliminada(letra: string) {
    setAlternativasEliminadas((prev) => {
      const novo = new Set(prev);
      if (novo.has(letra)) novo.delete(letra);
      else novo.add(letra);
      return novo;
    });
  }

  async function handleFinalizar() {
    setFinalizando(true);
    try {
      const tempoTotal = Math.round((Date.now() - inicioTentativaRef.current) / 1000);
      await finalizarTentativa(tentativa!.id, tempoTotal, 0);
      const [respostas, analise] = await Promise.all([getRespostasDaTentativa(tentativa!.id), getAnaliseTempoPorMateria(tentativa!.id)]);
      setRespostasFinais(respostas);
      setAnaliseTempo(analise);
      setFinalizado(true);
    } catch {
      alert('Não deu pra finalizar agora. Tenta de novo.');
    } finally {
      setFinalizando(false);
    }
  }

  function toggleExpandida(id: string) {
    setExpandidas((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!tentativa || questoes.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-on-surface-variant mb-4">Tentativa não encontrada ou sem questões.</p>
        <Link href="/estudo/questoes" className="text-primary font-bold">
          Voltar pro Banco de Questões
        </Link>
      </div>
    );
  }

  // ============================================
  // TELA DE RESULTADO
  // ============================================
  if (finalizado) {
    const corretas = corretasCalc;
    const erradas = erradasCalc;
    const discursivasRespondidas = respostasFinais.filter((r) => r.correta === null).length;
    const naoRespondidas = questoes.length - respostasFinais.length;
    const percentual = percentualCalc;
    const pieces = confettiPieces;

    const iconeResultado = percentual === null ? 'hourglass_empty' : percentual >= 70 ? 'emoji_events' : percentual >= 40 ? 'trending_up' : 'fitness_center';
    const titulo =
      percentual === null ? 'Registrado!' : percentual >= 70 ? 'Parabéns! Desempenho incrível! 🌟' : percentual >= 40 ? 'Bom progresso! Continue assim 🚀' : 'Todo mundo começa assim — vamos revisar 🌱';

    const circunferencia = 2 * Math.PI * 66;
    const offset = percentual !== null ? circunferencia - (percentual / 100) * circunferencia : circunferencia;

    const respostaPorQuestao = new Map(respostasFinais.map((r) => [r.questao_id, r]));
    const questoesFiltradas = questoes.filter((q) => {
      const r = respostaPorQuestao.get(q.id);
      if (filtroRevisao === 'acertos') return r?.correta === true;
      if (filtroRevisao === 'erros') return r?.correta === false;
      if (filtroRevisao === 'discursivas') return q.tipo === 'discursiva';
      return true;
    });

    return (
      <div className="pt-6 pb-16 space-y-6 relative">
        {foiBem && (
          <div className="fixed inset-0 pointer-events-none z-0">
            {pieces.map((p) => (
              <div
                key={p.id}
                style={{
                  position: 'absolute',
                  top: '-10vh',
                  left: `${p.left}vw`,
                  width: p.size,
                  height: p.size,
                  backgroundColor: p.color,
                  borderRadius: p.rounded ? '50%' : '2px',
                  animation: `confetti-fall ${p.duration}s linear forwards`,
                }}
              />
            ))}
          </div>
        )}
        <style>{`@keyframes confetti-fall { to { transform: translateY(110vh) rotate(540deg); } }`}</style>

        {/* Contexto do treino avulso */}
        {tentativa.filtros_aplicados && (
          <div className="relative z-10 bg-surface-container-lowest rounded-xl p-4 border border-outline-variant/20 flex items-center gap-3">
            <span className="material-symbols-outlined text-secondary">tune</span>
            <span className="text-sm">
              <span className="font-bold text-primary">Treino Avulso</span> — Sessão Concluída
              {(tentativa.filtros_aplicados as any)?.apenas_erros_anteriores && (
                <span className="ml-2 text-xs bg-surface-container-low px-2 py-0.5 rounded-full">Filtro &quot;Só erros anteriores&quot; ativado</span>
              )}
            </span>
          </div>
        )}

        {/* Hero do resultado */}
        <section className="relative z-10 bg-surface-container-lowest rounded-3xl p-6 md:p-8 shadow-md flex flex-col md:flex-row items-center gap-8">
          <div className="relative w-40 h-40 md:w-48 md:h-48 shrink-0 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 160 160">
              <circle cx="80" cy="80" fill="none" r="66" stroke="#f0e6eb" strokeWidth="14" />
              <circle
                cx="80"
                cy="80"
                fill="none"
                r="66"
                stroke="#7a5365"
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={circunferencia}
                strokeDashoffset={offset}
                style={{ transition: 'stroke-dashoffset 1s ease-out' }}
              />
            </svg>
            <div className="absolute flex flex-col items-center text-center">
              <span className="font-headline font-extrabold text-3xl">{percentual !== null ? `${percentual}%` : '—'}</span>
              <span className="text-xs text-on-surface-variant uppercase font-bold">Aproveitamento</span>
            </div>
          </div>

          <div className="flex flex-col gap-5 w-full">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 shrink-0 hidden sm:block">
                <IconeEstudo icone={iconeResultado} tamanho={32} className="w-full h-full" />
              </div>
              <div>
                <h1 className="font-headline font-extrabold text-xl md:text-2xl mb-1">{titulo}</h1>
                <p className="text-on-surface-variant">Você concluiu esse treino avulso.</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
              <div className="bg-secondary-container/30 border border-secondary-container rounded-2xl p-4 flex flex-col items-center text-center">
                <span className="font-headline font-bold text-secondary text-xl">{corretas}</span>
                <span className="text-xs text-on-surface-variant mt-1">Corretas</span>
              </div>
              <div className="bg-error-container/30 border border-error-container rounded-2xl p-4 flex flex-col items-center text-center">
                <span className="font-headline font-bold text-error text-xl">{erradas}</span>
                <span className="text-xs text-on-surface-variant mt-1">Erradas</span>
              </div>
              <div className="bg-surface-variant rounded-2xl p-4 flex flex-col items-center text-center border border-surface-container-highest">
                <span className="font-headline font-bold text-xl">{discursivasRespondidas}</span>
                <span className="text-xs text-on-surface-variant mt-1">Revisar</span>
              </div>
              <div className="bg-surface-container-low rounded-2xl p-4 flex flex-col items-center text-center border border-surface-container">
                <span className="font-headline font-bold text-xl flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">schedule</span> {formatarTempo(tentativa.tempo_total_segundos || 0)}
                </span>
                <span className="text-xs text-on-surface-variant mt-1">Tempo</span>
              </div>
            </div>
            {naoRespondidas > 0 && <p className="text-on-surface-variant text-sm">{naoRespondidas} questão(ões) não respondida(s).</p>}
          </div>
        </section>

        {/* Tempo por Matéria — pedido em 16/set/2026 */}
        {analiseTempo.porMateria.length > 0 && (
          <section className="relative z-10 bg-surface-container-lowest rounded-2xl p-6 shadow-sm">
            <h3 className="font-headline font-bold text-lg mb-1 flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">schedule</span> Tempo por Matéria
            </h3>
            <p className="text-sm text-on-surface-variant mb-4">
              Média geral desta tentativa: <strong>{formatarTempo(analiseTempo.mediaGeralSegundos)}</strong> por questão.
            </p>
            <div className="space-y-2.5">
              {analiseTempo.porMateria.map((m) => {
                const diffPercentual = analiseTempo.mediaGeralSegundos > 0 ? Math.round(((m.tempoMedioSegundos - analiseTempo.mediaGeralSegundos) / analiseTempo.mediaGeralSegundos) * 100) : 0;
                const diagnostico = diffPercentual >= 20 ? 'acima da média' : diffPercentual <= -20 ? 'abaixo da média' : 'dentro da média';
                const cor = diffPercentual >= 20 ? 'text-error' : diffPercentual <= -20 ? 'text-secondary' : 'text-on-surface-variant';
                return (
                  <div key={m.disciplinaId} className="flex items-center justify-between gap-3 bg-surface-container-low rounded-lg px-4 py-2.5 text-sm">
                    <div>
                      <span className="font-bold">{m.disciplina}</span>
                      <span className="text-on-surface-variant"> — {m.questoes} questão(ões)</span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold">{formatarTempo(m.tempoMedioSegundos)}/questão</span>
                      <span className={`block text-xs font-bold ${cor}`}>{diagnostico}{diffPercentual !== 0 ? ` (${diffPercentual > 0 ? '+' : ''}${diffPercentual}%)` : ''}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Revisão das questões */}
        <section className="relative z-10 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-headline font-bold text-lg flex items-center gap-2">
                Revisão das Questões <span className="text-xs px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant">{questoes.length} itens</span>
              </h2>
            </div>
            <div className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-full overflow-x-auto">
              {(
                [
                  { key: 'todas', label: `Todas (${questoes.length})` },
                  { key: 'acertos', label: `Acertos (${corretas})` },
                  { key: 'erros', label: `Erros (${erradas})` },
                  { key: 'discursivas', label: `Discursiva (${questoes.filter((q) => q.tipo === 'discursiva').length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFiltroRevisao(f.key)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all ${filtroRevisao === f.key ? 'bg-primary-container text-on-primary-container shadow-sm' : 'text-on-surface-variant'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {questoesFiltradas.map((q, i) => {
              const r = respostaPorQuestao.get(q.id);
              const acertou = r?.correta === true;
              const errou = r?.correta === false;
              const alts = alternativasPorQuestao[q.id] || [];
              const respostaTexto = r?.resposta_selecionada ? alts.find((a) => a.letra === r.resposta_selecionada)?.texto : null;
              const gabaritoAlt = alts.find((a) => a.correta);
              const numero = questoes.indexOf(q) + 1;
              const aberta = expandidas.has(q.id);

              return (
                <div key={q.id} className={`bg-surface-container-lowest rounded-xl border overflow-hidden ${errou ? 'border-primary-fixed-dim/60' : q.tipo === 'discursiva' ? 'border-tertiary-fixed-dim/60' : 'border-outline-variant/30'}`}>
                  <button type="button" onClick={() => toggleExpandida(q.id)} className="w-full p-4 text-left flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className="w-8 h-8 rounded-full bg-surface-container-high flex items-center justify-center font-bold text-xs shrink-0">{String(numero).padStart(2, '0')}</span>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          {q.tipo === 'discursiva' ? (
                            <span className="text-xs font-bold bg-tertiary-container text-on-tertiary-container px-2 py-0.5 rounded-full">Discursiva</span>
                          ) : acertou ? (
                            <span className="text-xs font-bold bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-full">Você Acertou ✨</span>
                          ) : errou ? (
                            <span className="text-xs font-bold bg-primary-fixed text-on-primary-fixed-variant px-2 py-0.5 rounded-full">Você Errou</span>
                          ) : (
                            <span className="text-xs font-bold bg-surface-variant text-on-surface-variant px-2 py-0.5 rounded-full">Em branco</span>
                          )}
                        </div>
                        <p className="font-semibold line-clamp-2">{q.enunciado}</p>
                        {(respostaTexto || gabaritoAlt) && q.tipo !== 'discursiva' && (
                          <div className="flex flex-col sm:flex-row gap-x-4 mt-1.5 text-xs font-semibold">
                            {respostaTexto && (
                              <span className={errou ? 'text-error' : 'text-secondary'}>
                                Sua resposta: <strong>{r?.resposta_selecionada}</strong>
                              </span>
                            )}
                            {errou && gabaritoAlt && (
                              <span className="text-secondary">
                                Gabarito: <strong>{gabaritoAlt.letra}</strong>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-on-surface-variant shrink-0">{aberta ? 'expand_less' : 'expand_more'}</span>
                  </button>
                  {aberta && (
                    <div className="px-4 pb-4 pt-1 border-t border-outline-variant/20 bg-surface-bright">
                      <div className="bg-surface-container-low rounded-lg p-4 mt-2 space-y-2">
                        {q.tipo !== 'discursiva' && (
                          <ul className="text-sm space-y-1">
                            {alts.map((a) => (
                              <li key={a.id} className={a.correta ? 'text-secondary font-bold' : r?.resposta_selecionada === a.letra ? 'text-error font-bold' : 'text-on-surface-variant'}>
                                ({a.letra}) <TextoQuestao as="span" texto={a.texto} />
                              </li>
                            ))}
                          </ul>
                        )}
                        {q.gabarito_comentado ? (
                          <div className="pt-2 border-t border-outline-variant/20">
                            <p className="text-xs font-bold text-primary flex items-center gap-1 mb-1">
                              <span className="material-symbols-outlined text-sm">school</span> Comentário
                            </p>
                            <p className="text-sm text-on-surface-variant whitespace-pre-wrap">{q.gabarito_comentado}</p>
                          </div>
                        ) : (
                          <p className="text-xs text-outline italic">Sem comentário de gabarito cadastrado.</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-outline-variant/20">
          <Link href="/estudo/questoes" className="w-full sm:w-auto px-5 py-2.5 rounded-full text-sm bg-surface-container text-on-surface-variant font-bold flex items-center justify-center gap-2">
            <span className="material-symbols-outlined text-lg">arrow_back</span> Voltar ao Banco de Questões
          </Link>
          <Link href="/estudo/desempenho" className="w-full sm:w-auto px-5 py-2.5 rounded-full text-sm bg-primary text-on-primary font-bold flex items-center justify-center gap-2 shadow-md">
            Ver Meu Desempenho <span className="material-symbols-outlined text-lg">trending_up</span>
          </Link>
        </div>
      </div>
    );
  }

  // ============================================
  // TELA DE RESOLUÇÃO (em andamento)
  // ============================================
  const respostaCorreta = questaoAtual.tipo !== 'discursiva' ? alternativas.find((a) => a.correta) : null;

  return (
    <div className="pt-6 pb-8 grid grid-cols-1 md:grid-cols-[1fr_280px] gap-6 items-start">
      <div className="flex flex-col gap-4">
        <div className="bg-surface-container-lowest rounded-xl p-4 flex flex-col sm:flex-row justify-between items-center gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <Link href="/estudo/questoes" className="text-xs font-bold text-on-surface-variant flex items-center gap-1 hover:text-error">
              <span className="material-symbols-outlined text-base">logout</span> Sair
            </Link>
            <span className="material-symbols-outlined text-primary">timer</span>
            <span className="font-bold">{formatarTempo(Math.round((Date.now() - inicioTentativaRef.current) / 1000))}</span>
            <button type="button" onClick={() => setModalReportarAberto(true)} className="text-xs font-bold text-outline flex items-center gap-1 hover:text-error" title="Reportar erro nessa questão">
              <span className="material-symbols-outlined text-base">flag</span> Reportar
            </button>
          </div>
          <div className="flex-grow max-w-md w-full">
            <div className="flex justify-between text-xs text-on-surface-variant mb-1">
              <span>
                Questão {indice + 1} de {questoes.length} <span className="text-outline">(Q-{questaoAtual.numero_sequencial})</span>
              </span>
              <span>{Math.round(((indice + 1) / questoes.length) * 100)}% concluído</span>
            </div>
            <div className="w-full bg-surface-container-high rounded-full h-3 overflow-hidden">
              <div className="bg-secondary h-3 rounded-full transition-all duration-500" style={{ width: `${((indice + 1) / questoes.length) * 100}%` }} />
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col gap-4">
          {questaoAtual.texto_apoio && (
            <div className="bg-surface-container p-4 rounded-lg border-l-4 border-primary-container">
              <h4 className="text-xs text-on-surface-variant mb-2 font-bold uppercase">Texto de Apoio</h4>
              <TextoQuestao leitura className="text-[15px] text-on-surface" texto={questaoAtual.texto_apoio} />
            </div>
          )}
          <TextoQuestao leitura className="text-[17px] font-medium text-on-surface" texto={questaoAtual.enunciado} />

          {questaoAtual.tipo === 'discursiva' ? (
            <div>
              <label className="flex items-center gap-2 cursor-pointer mb-3">
                <input type="checkbox" checked={discursivaRespondida} onChange={(e) => setDiscursivaRespondida(e.target.checked)} className="w-4 h-4 accent-primary" />
                <span className="font-bold">Já respondi (no papel ou de cabeça)</span>
              </label>
              {questaoAtual.gabarito_comentado && (
                <>
                  <button type="button" onClick={() => setMostrarGabaritoDiscursiva((v) => !v)} className="text-primary text-sm font-bold">
                    {mostrarGabaritoDiscursiva ? 'Esconder' : 'Ver'} resposta esperada
                  </button>
                  {mostrarGabaritoDiscursiva && <p className="text-on-surface-variant mt-2 p-3 rounded-lg bg-surface-container-high whitespace-pre-wrap">{questaoAtual.gabarito_comentado}</p>}
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {alternativas.map((a) => {
                const selecionada = respostaLetra === a.letra;
                const eliminada = alternativasEliminadas.has(a.letra);
                const mostrarComoCorreta = confirmada && a.correta;
                const mostrarComoErrada = confirmada && selecionada && !a.correta;
                return (
                  <div key={a.id} className="relative">
                    <button
                      type="button"
                      disabled={confirmada}
                      onClick={() => setRespostaLetra(a.letra)}
                      className={`w-full text-left rounded-lg p-4 pr-12 pb-10 flex items-start gap-3 transition-colors relative ${
                        mostrarComoCorreta
                          ? 'bg-secondary-container/50 border-2 border-secondary'
                          : mostrarComoErrada
                            ? 'bg-error-container/40 border-2 border-error'
                            : selecionada
                              ? 'bg-primary-fixed border-2 border-primary'
                              : eliminada
                                ? 'bg-surface-container-low/50 border border-surface-container opacity-60'
                                : 'bg-surface-container-low hover:bg-surface-container-high border border-surface-container'
                      }`}
                    >
                      <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold ${selecionada || mostrarComoCorreta ? 'bg-primary text-on-primary' : 'bg-surface-variant text-on-surface-variant'}`}>
                        {a.letra}
                      </div>
                      <TextoQuestao leitura className={`mt-1 flex-1 min-w-0 text-[16px] ${eliminada && !selecionada ? 'line-through text-on-surface-variant' : ''}`} texto={a.texto} />
                      {mostrarComoCorreta && <span className="absolute right-4 top-4 material-symbols-outlined text-secondary">check_circle</span>}
                      {mostrarComoErrada && <span className="absolute right-4 top-4 material-symbols-outlined text-error">cancel</span>}
                    </button>
                    {!confirmada && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleEliminada(a.letra);
                        }}
                        title={eliminada ? 'Desfazer eliminação' : 'Eliminar essa alternativa'}
                        className={`absolute right-2 bottom-2 w-7 h-7 rounded-full flex items-center justify-center transition-colors ${eliminada ? 'bg-tertiary-container text-on-tertiary-container' : 'text-outline/70 hover:text-outline hover:bg-surface-container-high'}`}
                      >
                        <span className="material-symbols-outlined text-lg">{eliminada ? 'undo' : 'content_cut'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
              {confirmada && respostaCorreta && (
                <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-lg p-2 text-center">
                  Gabarito: <strong className="text-secondary">{respostaCorreta.letra}</strong>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-center gap-3">
          <div className="flex gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleVoltar}
              disabled={indice === 0}
              className="flex-1 sm:flex-none py-2.5 px-5 rounded-full text-sm bg-surface-container border border-outline-variant text-on-surface-variant font-bold hover:bg-surface-variant transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-lg">arrow_back</span> Voltar
            </button>
            <button type="button" onClick={handlePular} className="flex-1 sm:flex-none py-2.5 px-5 rounded-full text-sm bg-surface-container border border-outline-variant text-on-surface-variant font-bold hover:bg-surface-variant transition-colors">
              Pular Questão
            </button>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
            {questaoAtual.tipo === 'discursiva' ? (
              <button
                type="button"
                onClick={irParaProxima}
                disabled={!discursivaRespondida}
                className="w-full sm:w-auto py-2.5 px-5 rounded-full text-sm bg-primary text-on-primary font-bold hover:opacity-90 transition-opacity shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {ultimaQuestao ? 'Finalizar' : 'Próxima'} <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </button>
            ) : !confirmada ? (
              <button
                type="button"
                onClick={handleConfirmar}
                disabled={!respostaLetra || salvando}
                className="w-full sm:w-auto py-2.5 px-5 rounded-full text-sm bg-primary text-on-primary font-bold hover:opacity-90 transition-opacity shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {salvando ? 'Confirmando...' : mostrarFeedbackImediato ? 'Responder' : ultimaQuestao ? 'Responder e Finalizar' : 'Responder e Próxima'}
              </button>
            ) : (
              <button type="button" onClick={irParaProxima} disabled={finalizando} className="w-full sm:w-auto py-2.5 px-5 rounded-full text-sm bg-primary text-on-primary font-bold hover:opacity-90 transition-opacity shadow-md flex items-center justify-center gap-2 disabled:opacity-60">
                {finalizando ? 'Finalizando...' : ultimaQuestao ? 'Finalizar' : 'Próxima questão'} <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sidebar — só desktop */}
      <aside className="hidden md:flex flex-col gap-4 sticky top-4">
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-sm flex flex-col items-center text-center">
          <div className="w-28 h-28 mb-3">
            <IconeEstudo icone="lightbulb" tamanho={48} className="w-full h-full" />
          </div>
          <div className="bg-surface-container-low p-3 rounded-lg relative">
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-surface-container-low rotate-45" />
            <p className="text-sm relative z-10">&quot;{frase}&quot;</p>
          </div>
        </div>

        {mostrarFeedbackImediato && (
          <div className="bg-surface-container-lowest rounded-xl p-4 shadow-sm">
            <h3 className="text-xs text-on-surface-variant mb-2 px-1 font-bold uppercase">Seu Desempenho Aqui</h3>
            <div className="flex justify-between items-center px-1 py-1.5">
              <span>Acertos</span>
              <span className="font-headline font-bold text-secondary">{sessaoCorretas}</span>
            </div>
            <div className="flex justify-between items-center px-1 py-1.5">
              <span>Erros</span>
              <span className="font-headline font-bold text-error">{sessaoErradas}</span>
            </div>
          </div>
        )}
      </aside>

      {modalReportarAberto && <ReportarErroModal questaoId={questaoAtual.id} onFechar={() => setModalReportarAberto(false)} />}
    </div>
  );
}
