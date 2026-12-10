'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import { ReportarErroModal } from '@/components/estudo/ReportarErroModal';
import {
  getTentativaById, getQuestoesPorIds, getAlternativasPorQuestaoIds,
  getRespostasDaTentativa, registrarResposta, registrarPausa, retomarPausa, getPausasDaTentativa,
  finalizarTentativa, getCargoById, getConcursoById, getAnaliseTempoPorMateria,
} from '@/lib/supabase/estudo';
import type { AnaliseTempoMateria } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Questao, QuestaoAlternativa, Tentativa, TentativaResposta, TentativaPausa } from '@/types/estudo';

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

export default function ResolverTentativaPage({ params }: { params: { id: string; cargoId: string; tentativaId: string } }) {
  const router = useRouter();
  const [tentativa, setTentativa] = useState<Tentativa | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [alternativasPorQuestao, setAlternativasPorQuestao] = useState<Record<string, QuestaoAlternativa[]>>({});
  const [loading, setLoading] = useState(true);

  const [indice, setIndice] = useState(0);
  const [respostaLetra, setRespostaLetra] = useState<string | null>(null);
  const [alternativasEliminadas, setAlternativasEliminadas] = useState<Set<string>>(new Set());
  const [modalReportarAberto, setModalReportarAberto] = useState(false);
  const [discursivaRespondida, setDiscursivaRespondida] = useState(false);
  const [mostrarGabarito, setMostrarGabarito] = useState(false);
  const [salvandoResposta, setSalvandoResposta] = useState(false);

  const [tempoAtivo, setTempoAtivo] = useState(0);
  const [tempoPausado, setTempoPausado] = useState(0);
  const [pausaAtualId, setPausaAtualId] = useState<string | null>(null);
  const [pausando, setPausando] = useState(false);
  const inicioQuestaoRef = useRef<number>(Date.now());

  const [sessaoCorretas, setSessaoCorretas] = useState(0);
  const [sessaoErradas, setSessaoErradas] = useState(0);

  const [finalizado, setFinalizado] = useState(false);
  const [finalizando, setFinalizando] = useState(false);
  const [respostasFinais, setRespostasFinais] = useState<TentativaResposta[]>([]);

  // Histórico de pausas — pedido em 31/ago/2026: "quantas
  // pausas você fez, tempo total, dias/semanas pra terminar".
  const [pausas, setPausas] = useState<TentativaPausa[]>([]);
  const [analiseTempo, setAnaliseTempo] = useState<{ porMateria: AnaliseTempoMateria[]; mediaGeralSegundos: number }>({ porMateria: [], mediaGeralSegundos: 0 });

  // Precisa ficar no topo do componente (incondicional) — hooks não podem
  // ser chamados dentro de um `if`. `foiBem` é false até finalizar (array
  // vazio), então não gera confete antes da hora.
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
    const cg = await getCargoById(params.cargoId);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));

    const questaoIds = (t.filtros_aplicados as { questao_ids?: string[] } | null)?.questao_ids || [];
    const [qs, respostas, pausasDaTentativa, analise] = await Promise.all([
      getQuestoesPorIds(questaoIds),
      getRespostasDaTentativa(t.id),
      getPausasDaTentativa(t.id),
      getAnaliseTempoPorMateria(t.id),
    ]);
    setQuestoes(qs);
    setPausas(pausasDaTentativa);
    setAnaliseTempo(analise);
    const altPorQuestao = await getAlternativasPorQuestaoIds(qs.map((q) => q.id));
    setAlternativasPorQuestao(altPorQuestao);

    const respostasMap: Record<string, TentativaResposta> = {};
    respostas.forEach((r) => { respostasMap[r.questao_id] = r; });

    if (t.finalizado_em) {
      setFinalizado(true);
      setRespostasFinais(respostas);
    } else {
      setSessaoCorretas(respostas.filter((r) => r.correta === true).length);
      setSessaoErradas(respostas.filter((r) => r.correta === false).length);
      const primeiraNaoRespondida = qs.findIndex((q) => !respostasMap[q.id]);
      setIndice(primeiraNaoRespondida >= 0 ? primeiraNaoRespondida : 0);
      setTempoAtivo(t.tempo_total_segundos || 0);

      // ACHADO REAL em 31/ago/2026: se a pessoa pausou e FECHOU a aba
      // (em vez de deixar aberta), ao reabrir depois o app não sabia
      // que a pausa continuava aberta — o relógio de pausa só contava
      // enquanto a aba ficava de fato aberta com o timer JS rodando,
      // não o tempo de calendário real. Agora: acha a pausa sem
      // retomado_em (ainda aberta) e soma o tempo REAL decorrido
      // desde que pausou (não só o que já estava salvo).
      const pausaAberta = pausasDaTentativa.find((p) => !p.retomado_em);
      const pausadoSalvo = t.tempo_pausado_total_segundos || 0;
      if (pausaAberta) {
        const decorridoDesdePausa = Math.max(0, Math.round((Date.now() - new Date(pausaAberta.pausado_em).getTime()) / 1000));
        setTempoPausado(pausadoSalvo + decorridoDesdePausa);
        setPausaAtualId(pausaAberta.id);
      } else {
        setTempoPausado(pausadoSalvo);
      }
    }

    setLoading(false);
  }, [params.tentativaId]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (finalizado) return;
    const intervalo = setInterval(() => {
      if (pausaAtualId) {
        setTempoPausado((v) => v + 1);
      } else {
        setTempoAtivo((v) => v + 1);
      }
    }, 1000);
    return () => clearInterval(intervalo);
  }, [pausaAtualId, finalizado]);

  useEffect(() => {
    inicioQuestaoRef.current = Date.now();
    setRespostaLetra(null);
    setDiscursivaRespondida(false);
    setMostrarGabarito(false);
  }, [indice]);

  const questaoAtual = questoes[indice];
  // Mesmo padrão da tela avulsa — pedido em 17/set/2026:
  // o painel "Seu Desempenho Aqui" também precisa ficar oculto por
  // padrão, só aparece se a opção foi ligada antes de começar.
  const mostrarFeedbackImediato = (tentativa?.filtros_aplicados as { mostrar_feedback_imediato?: boolean } | null)?.mostrar_feedback_imediato ?? false;
  const alternativasAtuais = questaoAtual ? alternativasPorQuestao[questaoAtual.id] || [] : [];
  const ultimaQuestao = indice === questoes.length - 1;
  const frase = FRASES_INCENTIVO[indice % FRASES_INCENTIVO.length];

  async function handlePausar() {
    if (!tentativa) return;
    setPausando(true);
    try {
      const pausa = await registrarPausa(tentativa.id);
      setPausaAtualId(pausa.id);
    } catch (err) {
      console.error('Erro ao pausar:', err);
      alert('Não deu pra pausar agora. Tenta de novo em instantes.');
    } finally {
      setPausando(false);
    }
  }

  async function handleRetomar() {
    if (!pausaAtualId) return;
    setPausando(true);
    try {
      await retomarPausa(pausaAtualId);
      setPausaAtualId(null);
    } catch (err) {
      console.error('Erro ao retomar:', err);
      alert('Não deu pra retomar agora. Tenta de novo em instantes.');
    } finally {
      setPausando(false);
    }
  }

  async function salvarRespostaAtual(): Promise<boolean> {
    if (!tentativa || !questaoAtual) return false;
    const tempoGasto = Math.round((Date.now() - inicioQuestaoRef.current) / 1000);

    let resposta: string | null = null;
    let correta: boolean | null = null;

    if (questaoAtual.tipo === 'discursiva') {
      if (!discursivaRespondida) {
        alert('Marca "Já respondi" antes de continuar (ou pula a questão).');
        return false;
      }
      resposta = 'respondida';
      correta = null;
    } else {
      if (!respostaLetra) {
        alert('Escolhe uma alternativa antes de continuar.');
        return false;
      }
      resposta = respostaLetra;
      correta = alternativasAtuais.find((a) => a.correta)?.letra === respostaLetra;
    }

    setSalvandoResposta(true);
    try {
      await registrarResposta(tentativa.id, questaoAtual.id, resposta, correta, tempoGasto);
      if (correta === true) setSessaoCorretas((v) => v + 1);
      if (correta === false) setSessaoErradas((v) => v + 1);
      return true;
    } catch (err) {
      console.error('Erro ao registrar resposta:', err);
      alert('Não deu pra salvar a resposta agora. Tenta de novo em instantes.');
      return false;
    } finally {
      setSalvandoResposta(false);
    }
  }

  async function handleProxima() {
    const ok = await salvarRespostaAtual();
    if (!ok) return;
    setAlternativasEliminadas(new Set());
    setIndice((i) => i + 1);
  }

  function handleVoltar() {
    if (indice > 0) {
      setAlternativasEliminadas(new Set());
      setIndice((i) => i - 1);
    }
  }

  function handlePular() {
    // Corrigido em 16/set/2026: pular a ÚLTIMA questão só incrementava
    // o índice além do fim da lista (tela em branco) — agora finaliza
    // de verdade, sem tentar salvar resposta nenhuma pra essa questão
    // (ela fica corretamente como "não respondida").
    if (ultimaQuestao) {
      handleFinalizar(false);
      return;
    }
    setAlternativasEliminadas(new Set());
    setIndice((i) => i + 1);
  }

  function toggleEliminada(letra: string) {
    setAlternativasEliminadas((prev) => {
      const novo = new Set(prev);
      if (novo.has(letra)) novo.delete(letra);
      else novo.add(letra);
      return novo;
    });
  }

  async function handleFinalizar(salvarAtual: boolean = true) {
    if (!tentativa) return;
    // Corrigido em 16/set/2026: a condição estava invertida — salvava
    // a resposta atual em TODAS as questões, MENOS a última. Isso
    // fazia o botão "Finalizar" na última questão pular o salvamento
    // e contar a resposta selecionada como "não respondida". Agora
    // salva sempre que salvarAtual for true (que é o padrão) — seja
    // finalizando na última questão ou antecipando o fim em qualquer
    // outra. Só vira false quando "Pular Questão" é usado na última
    // questão (não tem resposta pra salvar, é um pulo mesmo).
    if (salvarAtual) {
      const ok = await salvarRespostaAtual();
      if (!ok) return;
    }
    setFinalizando(true);
    try {
      await finalizarTentativa(tentativa.id, tempoAtivo, tempoPausado);
      const respostas = await getRespostasDaTentativa(tentativa.id);
      setRespostasFinais(respostas);
      setFinalizado(true);
    } catch (err) {
      console.error('Erro ao finalizar tentativa:', err);
      alert('Não deu pra finalizar agora. Tenta de novo em instantes.');
    } finally {
      setFinalizando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!tentativa || questoes.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Tentativa não encontrada ou sem questões.</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}`)}>Voltar</Button>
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
      percentual === null ? 'Registrado!'
      : percentual >= 70 ? 'Parabéns! Desempenho incrível! 🌟'
      : percentual >= 40 ? 'Bom progresso! Continue assim 🚀'
      : 'Todo mundo começa assim — vamos revisar 🌱';

    const circunferencia = 2 * Math.PI * 54;
    const offset = percentual !== null ? circunferencia - (percentual / 100) * circunferencia : circunferencia;

    return (
      <div className="pt-6 pb-16 space-y-8 relative">
        {foiBem && (
          <div className="fixed inset-0 pointer-events-none z-0">
            {pieces.map((p) => (
              <div
                key={p.id}
                style={{
                  position: 'absolute', top: '-10vh', left: `${p.left}vw`, width: p.size, height: p.size,
                  backgroundColor: p.color, borderRadius: p.rounded ? '50%' : '2px',
                  animation: `confetti-fall ${p.duration}s linear forwards`,
                }}
              />
            ))}
          </div>
        )}

        <div className="relative z-10 space-y-2">
          <TrilhaEstudo
            itens={[
              { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
              { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
              { label: 'Tentativas', href: `/estudo/${params.id}/cargos/${params.cargoId}/tentativas` },
              { label: 'Resultado' },
            ]}
          />
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/tentativas`} className="text-primary text-sm font-bold flex items-center gap-1">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar às tentativas
          </Link>
        </div>

        {/* Hero do resultado */}
        <section className="relative z-10 bg-surface-container-lowest rounded-3xl p-6 md:p-8 estudo-shadow flex flex-col md:flex-row items-center gap-8">
          <div className="relative w-40 h-40 md:w-48 md:h-48 shrink-0 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
              <circle cx="60" cy="60" fill="none" r="54" stroke="#e9ddff" strokeWidth="8" />
              <circle
                cx="60" cy="60" fill="none" r="54" stroke="#3a675a" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={circunferencia} strokeDashoffset={offset}
                style={{ transition: 'stroke-dashoffset 1s ease-out' }}
              />
            </svg>
            <div className="absolute flex flex-col items-center text-center">
              <span className="font-headline font-extrabold text-3xl">{percentual !== null ? `${percentual}%` : '—'}</span>
              <span className="text-label-sm text-on-surface-variant">Aproveitamento</span>
            </div>
          </div>

          <div className="flex flex-col gap-5 w-full">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 shrink-0 hidden sm:block">
                <IconeEstudo icone={iconeResultado} tamanho={32} className="w-full h-full" />
              </div>
              <div>
                <h1 className="font-headline font-extrabold text-xl md:text-2xl mb-1">{titulo}</h1>
                <p className="text-on-surface-variant">Você concluiu essa {tentativa.tipo === 'simulado_completo' ? 'simulado' : 'sessão de treino'}.</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
              <div className="bg-secondary-container/30 border border-secondary-container rounded-2xl p-4 flex flex-col items-center text-center">
                <span className="font-headline font-bold text-secondary text-xl">{corretas}</span>
                <span className="text-label-sm text-on-surface-variant mt-1">Corretas</span>
              </div>
              <div className="bg-error-container/30 border border-error-container rounded-2xl p-4 flex flex-col items-center text-center">
                <span className="font-headline font-bold text-error text-xl">{erradas}</span>
                <span className="text-label-sm text-on-surface-variant mt-1">Erradas</span>
              </div>
              <div className="bg-surface-variant rounded-2xl p-4 flex flex-col items-center text-center border border-surface-container-highest">
                <span className="font-headline font-bold text-xl">{discursivasRespondidas}</span>
                <span className="text-label-sm text-on-surface-variant mt-1">Revisar</span>
              </div>
              <div className="bg-surface-container-low rounded-2xl p-4 flex flex-col items-center text-center border border-surface-container">
                <span className="font-headline font-bold text-xl flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">schedule</span> {formatarTempo(tempoAtivo)}
                </span>
                <span className="text-label-sm text-on-surface-variant mt-1">Tempo{tempoPausado > 0 ? ` (+${formatarTempo(tempoPausado)} pausa)` : ''}</span>
              </div>
            </div>
            {naoRespondidas > 0 && <p className="text-on-surface-variant text-sm">{naoRespondidas} questão(ões) não respondida(s).</p>}
          </div>
        </section>

        {/* Análise de Tempo por Matéria — pedido em
            16/set/2026: disciplinas usadas na tentativa + tempo médio
            por questão (geral e por matéria) + diagnóstico de
            excesso/falta de tempo. */}
        {analiseTempo.porMateria.length > 0 && (
          <section className="relative z-10 bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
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

        {/* Histórico de Pausas — pedido em 31/ago/2026:
            quantidade de pausas, tempo total pausado, e quanto tempo
            de calendário (dias/semanas) levou entre começar e
            terminar — útil pra quem pausa e volta dias depois. */}
        {(pausas.length > 0 || tentativa.finalizado_em) && (() => {
          const inicio = new Date(tentativa.iniciado_em);
          const fim = tentativa.finalizado_em ? new Date(tentativa.finalizado_em) : new Date();
          const diasCorridos = Math.floor((fim.getTime() - inicio.getTime()) / 86400000);
          const duracaoCalendario =
            diasCorridos === 0 ? 'no mesmo dia'
            : diasCorridos === 1 ? '1 dia depois de começar'
            : diasCorridos < 7 ? `${diasCorridos} dias depois de começar`
            : `${Math.round(diasCorridos / 7)} semana(s) depois de começar`;

          return (
            <section className="relative z-10 bg-surface-container-lowest rounded-2xl p-6 estudo-shadow">
              <h3 className="font-headline font-bold text-lg mb-4 flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary">history_toggle_off</span> Histórico de Pausas
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-surface-container-low rounded-xl p-4 text-center">
                  <span className="font-headline font-bold text-xl block">{pausas.length}</span>
                  <span className="text-label-sm text-on-surface-variant">Pausa(s) no total</span>
                </div>
                <div className="bg-surface-container-low rounded-xl p-4 text-center">
                  <span className="font-headline font-bold text-xl block">{formatarTempo(tempoPausado)}</span>
                  <span className="text-label-sm text-on-surface-variant">Tempo pausado (total)</span>
                </div>
                <div className="bg-surface-container-low rounded-xl p-4 text-center col-span-2 sm:col-span-1">
                  <span className="font-headline font-bold text-xl block">{diasCorridos === 0 ? '< 1 dia' : `${diasCorridos}d`}</span>
                  <span className="text-label-sm text-on-surface-variant">Terminou {duracaoCalendario}</span>
                </div>
              </div>
              {pausas.length > 0 && (
                <details className="mt-4 group">
                  <summary className="cursor-pointer text-primary font-bold text-sm flex items-center gap-1 list-none">
                    Ver cada pausa individualmente
                    <span className="material-symbols-outlined text-lg transform group-open:rotate-180 transition-transform">expand_more</span>
                  </summary>
                  <div className="mt-3 flex flex-col gap-2">
                    {pausas.map((p, i) => {
                      const inicioP = new Date(p.pausado_em);
                      const fimP = p.retomado_em ? new Date(p.retomado_em) : null;
                      const duracaoP = fimP ? Math.round((fimP.getTime() - inicioP.getTime()) / 60000) : null;
                      return (
                        <div key={p.id} className="flex justify-between items-center text-sm bg-surface-container-low rounded-lg px-4 py-2">
                          <span className="text-on-surface-variant">Pausa {i + 1} — {inicioP.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} às {inicioP.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                          <span className="font-bold">{duracaoP !== null ? `${duracaoP} min` : 'nunca retomada'}</span>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </section>
          );
        })()}

        {/* Revisão detalhada */}
        <section className="relative z-10 flex flex-col gap-4">
          <h2 className="font-headline font-bold text-xl border-b border-surface-variant pb-2">Revisão Detalhada</h2>
          <div className="flex flex-col gap-4">
            {questoes.map((q, i) => {
              const r = respostasFinais.find((res) => res.questao_id === q.id);
              const alts = alternativasPorQuestao[q.id] || [];
              const correta = alts.find((a) => a.correta);
              const acertou = r?.correta === true;
              const errou = r?.correta === false;

              return (
                <article key={q.id} className="bg-surface-container-lowest border border-surface-container rounded-2xl p-6 shadow-sm flex flex-col gap-4">
                  <div className="flex justify-between items-start gap-2 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold shrink-0 ${
                        acertou ? 'bg-secondary-container text-secondary' : errou ? 'bg-error-container text-error' : 'bg-surface-variant text-on-surface-variant'
                      }`}>
                        {i + 1}
                      </div>
                      <p className="font-bold">{q.enunciado.slice(0, 80)}{q.enunciado.length > 80 ? '…' : ''}</p>
                    </div>
                    {r ? (
                      <span className={`px-3 py-1 rounded-full text-label-sm font-bold flex items-center gap-1 border ${
                        acertou ? 'bg-secondary/10 text-secondary border-secondary' : errou ? 'bg-error/10 text-error border-error' : 'bg-surface-variant text-on-surface-variant border-outline-variant'
                      }`}>
                        <span className="material-symbols-outlined text-base">{acertou ? 'check_circle' : errou ? 'cancel' : 'help'}</span>
                        {acertou ? 'Correta' : errou ? 'Errada' : 'Pra revisar'}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-label-sm font-bold bg-surface-variant text-on-surface-variant">Não respondida</span>
                    )}
                  </div>

                  {q.tipo !== 'discursiva' && r && (
                    <div className={`flex flex-col sm:flex-row gap-4 p-4 rounded-xl border ${errou ? 'bg-error-container/20 border-error/20' : 'bg-surface-container-low border-surface-variant'}`}>
                      <div className="flex-1">
                        <span className="text-label-sm text-outline block mb-1">Sua Resposta</span>
                        <span className={`font-bold ${errou ? 'text-error line-through' : ''}`}>{r.resposta_selecionada}) <TextoQuestao as="span" texto={alts.find((a) => a.letra === r.resposta_selecionada)?.texto} /></span>
                      </div>
                      {errou && correta && (
                        <div className="flex-1">
                          <span className="text-label-sm text-outline block mb-1">Gabarito</span>
                          <span className="font-bold text-secondary">{correta.letra}) <TextoQuestao as="span" texto={correta.texto} /></span>
                        </div>
                      )}
                    </div>
                  )}

                  {q.gabarito_comentado && (
                    <details className="group">
                      <summary className="flex items-center justify-between cursor-pointer list-none bg-surface-container px-4 py-3 rounded-xl hover:bg-surface-container-high transition-colors">
                        <span className="text-primary font-bold flex items-center gap-2">
                          <span className="material-symbols-outlined">school</span> Comentário
                        </span>
                        <span className="material-symbols-outlined transform group-open:rotate-180 transition-transform text-on-surface-variant">expand_more</span>
                      </summary>
                      <div className="mt-3 px-4 py-3 text-on-surface-variant border-l-2 border-primary bg-surface-container-lowest rounded-r-xl">
                        <p>{q.gabarito_comentado}</p>
                      </div>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* Ações finais */}
        <section className="relative z-10 flex flex-col sm:flex-row justify-end items-center gap-3">
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/tentativas`}>
            <button className="w-full sm:w-auto px-5 py-2.5 rounded-full text-sm text-primary font-bold hover:bg-primary-container/30 transition-colors border-2 border-transparent hover:border-primary-container">
              Voltar ao Histórico
            </button>
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/treino`}>
            <button className="w-full sm:w-auto px-5 py-2.5 rounded-full text-sm bg-primary text-on-primary font-bold shadow-lg shadow-primary/30 hover:opacity-90 transition-all hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2">
              Novo Treino <span className="material-symbols-outlined text-lg">arrow_forward</span>
            </button>
          </Link>
        </section>
      </div>
    );
  }

  // ============================================
  // TELA DE RESOLUÇÃO
  // ============================================
  return (
    <div className="pt-6 pb-8 grid grid-cols-1 md:grid-cols-[1fr_280px] gap-6 items-start">
      <div className="flex flex-col gap-4">
        <div className="bg-surface-container-lowest rounded-xl p-4 flex flex-col sm:flex-row justify-between items-center gap-3 estudo-shadow">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-primary">timer</span>
            <span className="font-bold">{formatarTempo(tempoAtivo)}</span>
            <button type="button" onClick={() => setModalReportarAberto(true)} className="text-xs font-bold text-outline flex items-center gap-1 hover:text-error" title="Reportar erro nessa questão">
              <span className="material-symbols-outlined text-base">flag</span> Reportar
            </button>
            {pausaAtualId ? (
              <Button size="sm" variant="secondary" onClick={handleRetomar} isLoading={pausando}>Retomar</Button>
            ) : (
              <button onClick={handlePausar} disabled={pausando} className="bg-surface-container-low hover:bg-surface-container rounded-full p-2 text-primary transition-colors" aria-label="Pausar">
                <span className="material-symbols-outlined">pause</span>
              </button>
            )}
          </div>
          <div className="flex-grow max-w-md w-full">
            <div className="flex justify-between text-label-sm text-on-surface-variant mb-1">
              <span>Questão {indice + 1} de {questoes.length} <span className="text-outline">(Q-{questaoAtual.numero_sequencial})</span></span>
              <span>{Math.round(((indice + 1) / questoes.length) * 100)}% concluído</span>
            </div>
            <div className="w-full bg-surface-container-high rounded-full h-3 overflow-hidden">
              <div className="bg-secondary h-3 rounded-full transition-all duration-500" style={{ width: `${((indice + 1) / questoes.length) * 100}%` }} />
            </div>
          </div>
        </div>

        {pausaAtualId ? (
          <div className="bg-surface-container-lowest rounded-xl estudo-shadow p-8 text-center">
            <p className="text-on-surface-variant">Pausado. Clique em &quot;Retomar&quot; quando quiser continuar.</p>
          </div>
        ) : (
          <>
            <div className="bg-surface-container-lowest rounded-xl p-6 estudo-shadow flex flex-col gap-4">
              {questaoAtual.numero_na_prova != null && (
                <p className="text-label-sm text-on-surface-variant">Questão nº {questaoAtual.numero_na_prova}</p>
              )}
              {questaoAtual.texto_apoio && (
                <div className="bg-surface-container p-4 rounded-lg border-l-4 border-primary-container">
                  <h4 className="text-label-sm text-on-surface-variant mb-2" style={{ letterSpacing: '0.04em' }}>TEXTO DE APOIO</h4>
                  <TextoQuestao leitura className="text-[15px] text-on-surface" texto={questaoAtual.texto_apoio} />
                </div>
              )}
              <TextoQuestao leitura className="text-[17px] font-medium text-on-surface" texto={questaoAtual.enunciado} />

              {questaoAtual.tipo === 'discursiva' ? (
                <div>
                  <label className="flex items-center gap-2 cursor-pointer mb-3">
                    <input
                      type="checkbox"
                      checked={discursivaRespondida}
                      onChange={(e) => setDiscursivaRespondida(e.target.checked)}
                      className="w-4 h-4 accent-primary"
                    />
                    <span className="font-bold">Já respondi (no papel ou de cabeça)</span>
                  </label>
                  {questaoAtual.gabarito_comentado && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => setMostrarGabarito((v) => !v)}>
                        {mostrarGabarito ? 'Esconder' : 'Ver'} resposta esperada
                      </Button>
                      {mostrarGabarito && (
                        <p className="text-on-surface-variant mt-2 p-3 rounded-lg bg-surface-container-high">{questaoAtual.gabarito_comentado}</p>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {alternativasAtuais.map((a) => {
                    const selecionada = respostaLetra === a.letra;
                    const eliminada = alternativasEliminadas.has(a.letra);
                    return (
                      <div key={a.id} className="relative">
                        <button
                          type="button"
                          onClick={() => setRespostaLetra(a.letra)}
                          className={`w-full text-left rounded-lg p-4 pr-12 pb-10 flex items-start gap-3 transition-colors relative ${
                            selecionada
                              ? 'bg-primary-fixed border-2 border-primary'
                              : eliminada
                                ? 'bg-surface-container-low/50 border border-surface-container opacity-60'
                                : 'bg-surface-container-low hover:bg-surface-container-high border border-surface-container'
                          }`}
                        >
                          <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold ${selecionada ? 'bg-primary text-on-primary' : 'bg-surface-variant text-on-surface-variant'}`}>
                            {a.letra}
                          </div>
                          <TextoQuestao leitura className={`mt-1 flex-1 min-w-0 text-[16px] ${eliminada && !selecionada ? 'line-through text-on-surface-variant' : ''}`} texto={a.texto} />
                          {selecionada && <span className="absolute right-4 top-4 material-symbols-outlined text-primary">check_circle</span>}
                        </button>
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
                      </div>
                    );
                  })}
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
                {ultimaQuestao ? (
                  <Button onClick={() => handleFinalizar()} isLoading={finalizando || salvandoResposta} className="w-full sm:w-auto">Finalizar</Button>
                ) : (
                  <button
                    type="button"
                    onClick={handleProxima}
                    disabled={salvandoResposta}
                    className="w-full sm:w-auto py-2.5 px-5 rounded-full text-sm bg-primary text-on-primary font-bold hover:opacity-90 transition-opacity shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    Responder e Próxima <span className="material-symbols-outlined text-lg">arrow_forward</span>
                  </button>
                )}
                {!ultimaQuestao && (
                  <button type="button" onClick={() => handleFinalizar()} disabled={finalizando} className="text-error font-bold hover:underline">
                    Finalizar Tentativa
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Sidebar — só desktop */}
      <aside className="hidden md:flex flex-col gap-4 sticky top-4">
        <div className="bg-surface-container-lowest rounded-xl p-6 estudo-shadow flex flex-col items-center text-center">
          <div className="w-28 h-28 mb-3">
            <IconeEstudo icone="lightbulb" tamanho={48} className="w-full h-full" />
          </div>
          <div className="bg-surface-container-low p-3 rounded-lg relative">
            <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3 h-3 bg-surface-container-low rotate-45" />
            <p className="text-sm relative z-10">&quot;{frase}&quot;</p>
          </div>
        </div>

        {mostrarFeedbackImediato && (
          <div className="bg-surface-container-lowest rounded-xl p-4 estudo-shadow">
            <h3 className="text-label-sm text-on-surface-variant mb-2 px-1" style={{ letterSpacing: '0.04em' }}>SEU DESEMPENHO AQUI</h3>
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
