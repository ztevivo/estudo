'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BadgeEstudo } from '@/components/estudo/BadgeEstudo';
import { CompartilharComAmigoModal } from '@/components/estudo/CompartilharComAmigoModal';
import { BarraProgressoLote } from '@/components/ui';
import {
  getBancoQuestoes,
  deleteQuestao,
  updateQuestao,
  getTopicosParaFiltroGeral,
  getEstatisticasPorQuestaoIds,
  getQuestaoIdsErradasAnteriormente,
  getQuestoesParaTreinoGeral,
  iniciarTentativa,
  atualizarQuestoesEmLote,
  adicionarTopicoEmLote,
  excluirQuestoesEmLote,
  getCorrespondenciasDuplicidade,
  definirCompartilhamentoQuestao,
  definirCompartilhamentoEmLote,
} from '@/lib/supabase/estudo';
import type { QuestaoDoBanco, TopicoParaFiltro, CorrespondenciaDuplicidade } from '@/lib/supabase/estudo';
import type { TipoQuestao } from '@/types/estudo';

const TIPO_INFO: Record<string, { label: string; bg: string; texto: string; borda: string }> = {
  multipla_escolha: { label: 'Múltipla Escolha', bg: 'bg-secondary-container/30', texto: 'text-secondary', borda: 'border-secondary/20' },
  certo_errado: { label: 'Certo/Errado', bg: 'bg-tertiary-container/30', texto: 'text-tertiary', borda: 'border-tertiary/20' },
  discursiva: { label: 'Discursiva', bg: 'bg-primary-container/30', texto: 'text-primary', borda: 'border-primary/20' },
};

/** Banco de Questões — pedido em 30/ago/2026: questões
 *  podem ser avulsas ou vinculadas a uma prova, mas excluir a prova
 *  não apaga as questões daqui. Lista TUDO num lugar só, com filtro
 *  de avulsa/vinculada. Virou a tela CENTRAL do módulo em 14/set/2026:
 *  ganhou filtro por matéria/tópico (agrupado por concurso de origem),
 *  filtro "só as que errei antes", e o fluxo de montar um treino
 *  avulso sem precisar vincular a nenhuma prova específica — desenhado
 *  com o Google Stitch e implementado com dados 100% reais (sem
 *  inventar métricas que o sistema não tem). */
export default function BancoQuestoesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [questoes, setQuestoes] = useState<QuestaoDoBanco[]>([]);
  const [topicos, setTopicos] = useState<TopicoParaFiltro[]>([]);
  const [estatisticas, setEstatisticas] = useState<Record<string, { respondidas: number; corretas: number }>>({});
  const [correspondencias, setCorrespondencias] = useState<Record<string, CorrespondenciaDuplicidade[]>>({});
  const [painelDuplicidadeAberto, setPainelDuplicidadeAberto] = useState<string | null>(null);
  const [idsErrados, setIdsErrados] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<'todas' | 'avulsas' | 'vinculadas'>('todas');
  const [filtroConcursoId, setFiltroConcursoId] = useState<string>(() => searchParams.get('concursoId') || 'todos');
  const [filtroMateriaId, setFiltroMateriaId] = useState<string>('todas');
  const [filtroBanca, setFiltroBanca] = useState<string>('todas');
  const [filtroCargoId, setFiltroCargoId] = useState<string>('todos');
  const [filtroEscolaridade, setFiltroEscolaridade] = useState<string>('todas');
  const [semTopicoEspecifico, setSemTopicoEspecifico] = useState(false);
  const [apenasErros, setApenasErros] = useState(false);
  const [topicosSelecionados, setTopicosSelecionados] = useState<Set<string>>(new Set());
  const [disciplinasAbertas, setDisciplinasAbertas] = useState<Set<string>>(new Set());
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [gabaritosVisiveis, setGabaritosVisiveis] = useState<Set<string>>(new Set());
  const [modalTreinoAberto, setModalTreinoAberto] = useState(false);
  // Desligado por padrão — pedido em 16/set/2026: o
  // feedback visual imediato (certo/errado a cada resposta) só deve
  // aparecer se o usuário ligar essa opção antes de começar.
  const [mostrarFeedbackImediato, setMostrarFeedbackImediato] = useState(false);

  // Seleção em lote — pedido em 14/set/2026.
  const [modoSelecao, setModoSelecao] = useState(false);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [modalTopicoLoteAberto, setModalTopicoLoteAberto] = useState(false);
  const [modalAmigoQuestaoIds, setModalAmigoQuestaoIds] = useState<string[] | null>(null);
  const [modalEditarLoteAberto, setModalEditarLoteAberto] = useState(false);
  const [tipoLoteEscolhido, setTipoLoteEscolhido] = useState<TipoQuestao | ''>('');
  const [topicoLoteEscolhido, setTopicoLoteEscolhido] = useState<string>('');
  const [operacaoLote, setOperacaoLote] = useState<{ titulo: string; processados: number; total: number; estado: 'processando' | 'concluido' | 'erro' } | null>(null);

  // Geração de gabarito comentado em lote via IA — pedido no item 11.
  const [gerandoGabaritosLote, setGerandoGabaritosLote] = useState(false);
  const [progressoGabaritosLote, setProgressoGabaritosLote] = useState({ processados: 0, total: 0 });
  const [revisaoGabaritos, setRevisaoGabaritos] = useState<{ questaoId: string; enunciado: string; sugestao: string; salvo: boolean; erro?: string }[] | null>(null);
  const [iniciandoTreino, setIniciandoTreino] = useState(false);

  const carregar = useCallback(async () => {
    const [qs, tps] = await Promise.all([getBancoQuestoes(), getTopicosParaFiltroGeral()]);
    setQuestoes(qs);
    setTopicos(tps);
    const [stats, errados, dups] = await Promise.all([getEstatisticasPorQuestaoIds(qs.map((q) => q.id)), getQuestaoIdsErradasAnteriormente(), getCorrespondenciasDuplicidade()]);
    setEstatisticas(stats);
    setIdsErrados(errados);
    setCorrespondencias(dups);
    setLoading(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function toggleGabarito(id: string) {
    setGabaritosVisiveis((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function toggleTopico(id: string) {
    setTopicosSelecionados((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function toggleDisciplina(id: string) {
    setDisciplinasAbertas((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  // IDs de tópicos que são a própria disciplina (nível 2) — usado pro
  // filtro "Sem subtópico específico" (pedido em 14/set/2026: mostrar
  // quais questões estão marcadas só no nível da matéria, sem
  // subtópico, pra facilitar encontrar e completar a marcação).
  const idsNivelDisciplina = useMemo(() => new Set(topicos.filter((t) => t.nivel === 2).map((t) => t.id)), [topicos]);

  const filtradas = useMemo(() => {
    return questoes.filter((q) => {
      if (filtro === 'avulsas' && q.fase_id) return false;
      if (filtro === 'vinculadas' && !q.fase_id) return false;
      if (busca.trim() && !q.enunciado.toLowerCase().includes(busca.trim().toLowerCase())) return false;
      if (apenasErros && !idsErrados.has(q.id)) return false;
      if (topicosSelecionados.size > 0 && !q.topicoIds.some((t) => topicosSelecionados.has(t))) return false;
      if (filtroConcursoId !== 'todos' && q.concursoId !== filtroConcursoId) return false;
      if (filtroMateriaId !== 'todas') {
        const bateMateria = q.topicoIds.some((t) => (topicos.find((tp) => tp.id === t)?.disciplinaId || t) === filtroMateriaId);
        if (!bateMateria) return false;
      }
      if (filtroBanca !== 'todas' && q.banca !== filtroBanca) return false;
      if (filtroCargoId !== 'todos' && q.cargoId !== filtroCargoId) return false;
      if (filtroEscolaridade !== 'todas' && q.escolaridade !== filtroEscolaridade) return false;
      if (semTopicoEspecifico && (q.topicoIds.length === 0 || !q.topicoIds.every((t) => idsNivelDisciplina.has(t)))) return false;
      return true;
    });
  }, [questoes, filtro, busca, apenasErros, topicosSelecionados, idsErrados, filtroConcursoId, filtroMateriaId, filtroBanca, filtroCargoId, filtroEscolaridade, semTopicoEspecifico, idsNivelDisciplina, topicos]);

  // Opções reais pros filtros novos, derivadas das próprias questões —
  // nunca lista concurso/banca/cargo que não tem nenhuma questão.
  const opcoesMateria = useMemo(() => {
    const mapa = new Map<string, string>();
    topicos.filter((t) => t.nivel === 2).forEach((t) => { mapa.set(t.id, t.texto); });
    return Array.from(mapa.entries());
  }, [topicos]);

  const opcoesConcurso = useMemo(() => {
    const mapa = new Map<string, string>();
    questoes.forEach((q) => { if (q.concursoId && q.concursoNome) mapa.set(q.concursoId, q.concursoNome); });
    return Array.from(mapa.entries());
  }, [questoes]);
  const opcoesCargo = useMemo(() => {
    const mapa = new Map<string, string>();
    questoes.forEach((q) => { if (q.cargoId && q.cargoNome) mapa.set(q.cargoId, q.cargoNome); });
    return Array.from(mapa.entries());
  }, [questoes]);
  const opcoesBanca = useMemo(() => Array.from(new Set(questoes.map((q) => q.banca).filter((b): b is string => !!b))), [questoes]);
  const opcoesEscolaridade = useMemo(() => Array.from(new Set(questoes.map((q) => q.escolaridade).filter((e): e is string => !!e))), [questoes]);

  // Conta pro "Montar Treino": segue as mesmas regras de
  // getQuestoesParaTreinoGeral (ativa + vigente + tópico + erros),
  // sem o filtro de busca por texto (que é só pra navegar a lista, não
  // faz sentido restringir um treino a uma palavra-chave).
  const questoesElegiveisTreino = useMemo(() => {
    return questoes.filter((q) => {
      if (!q.ativo || q.situacao !== 'vigente') return false;
      if (apenasErros && !idsErrados.has(q.id)) return false;
      if (topicosSelecionados.size > 0 && !q.topicoIds.some((t) => topicosSelecionados.has(t))) return false;
      return true;
    });
  }, [questoes, apenasErros, topicosSelecionados, idsErrados]);

  const mostrarBarraTreino = topicosSelecionados.size > 0 || apenasErros;

  // Pedido em 17/set/2026: a lista de questões só aparece
  // depois de acionar algum filtro — não fica sempre visível com
  // tudo.
  const algumFiltroAtivo =
    busca.trim() !== '' ||
    filtro !== 'todas' ||
    apenasErros ||
    topicosSelecionados.size > 0 ||
    filtroConcursoId !== 'todos' ||
    filtroMateriaId !== 'todas' ||
    filtroBanca !== 'todas' ||
    filtroCargoId !== 'todos' ||
    filtroEscolaridade !== 'todas' ||
    semTopicoEspecifico;

  // Agrupa os tópicos por disciplina raiz (nível mais alto), cada
  // grupo carregando de qual concurso ela veio (ou "avulsa" se
  // cargo_id for null) — igual ao desenho do Stitch.
  // Pedido em 16/set/2026: o painel de Matérias & Tópicos
  // deve respeitar os filtros de origem já escolhidos (concurso, banca,
  // cargo, escolaridade) — ao selecionar um concurso, só aparecem as
  // matérias DAQUELE concurso; sem nenhum filtro de origem ativo, o
  // painel mostra tudo, sem restrição.
  const cargoIdsPermitidos = useMemo(() => {
    if (filtroConcursoId === 'todos' && filtroBanca === 'todas' && filtroCargoId === 'todos' && filtroEscolaridade === 'todas') return null;
    const set = new Set<string>();
    questoes.forEach((q) => {
      if (filtroConcursoId !== 'todos' && q.concursoId !== filtroConcursoId) return;
      if (filtroBanca !== 'todas' && q.banca !== filtroBanca) return;
      if (filtroCargoId !== 'todos' && q.cargoId !== filtroCargoId) return;
      if (filtroEscolaridade !== 'todas' && q.escolaridade !== filtroEscolaridade) return;
      if (q.cargoId) set.add(q.cargoId);
    });
    return set;
  }, [questoes, filtroConcursoId, filtroBanca, filtroCargoId, filtroEscolaridade]);

  const gruposDisciplina = useMemo(() => {
    // null = sem restrição (mostra tudo). Tópicos "avulsos/reaproveitáveis"
    // (cargoId null) sempre aparecem, já que não pertencem a nenhum
    // concurso específico pra serem excluídos por esse filtro.
    const topicosVisiveis = cargoIdsPermitidos === null ? topicos : topicos.filter((t) => !t.cargoId || cargoIdsPermitidos.has(t.cargoId));
    const grupos = new Map<string, { texto: string; cargoId: string | null; cargoNome: string | null; quantidadeQuestoes: number; filhos: TopicoParaFiltro[] }>();
    for (const t of topicosVisiveis) {
      if (t.nivel === 2) {
        const atual = grupos.get(t.id);
        grupos.set(t.id, { texto: t.texto, cargoId: t.cargoId, cargoNome: t.cargoNome, quantidadeQuestoes: t.quantidadeQuestoes, filhos: atual?.filhos || [] });
      }
    }
    for (const t of topicosVisiveis) {
      if (t.nivel > 2) {
        if (!grupos.has(t.disciplinaId)) grupos.set(t.disciplinaId, { texto: '(sem disciplina)', cargoId: t.cargoId, cargoNome: t.cargoNome, quantidadeQuestoes: 0, filhos: [] });
        grupos.get(t.disciplinaId)!.filhos.push(t);
      }
    }
    return Array.from(grupos.entries())
      .filter(([, g]) => g.filhos.length > 0)
      .map(([disciplinaId, g]) => ({ disciplinaId, ...g }));
  }, [topicos, cargoIdsPermitidos]);

  const nomeTopico = useCallback((id: string) => topicos.find((t) => t.id === id)?.texto || null, [topicos]);

  async function handleExcluir(id: string) {
    if (!confirm('Excluir essa questão do banco? Não pode ser desfeito.')) return;
    setExcluindo(id);
    const ok = await deleteQuestao(id);
    if (ok) setQuestoes((prev) => prev.filter((q) => q.id !== id));
    else alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    setExcluindo(null);
  }

  async function handleAlternarAtivo(q: QuestaoDoBanco) {
    try {
      await updateQuestao(q.id, { ativo: !q.ativo });
      setQuestoes((prev) => prev.map((x) => (x.id === q.id ? { ...x, ativo: !x.ativo } : x)));
    } catch {
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  async function handleAlternarCompartilhamento(q: QuestaoDoBanco) {
    try {
      await definirCompartilhamentoQuestao(q.id, !q.compartilhada);
      setQuestoes((prev) => prev.map((x) => (x.id === q.id ? { ...x, compartilhada: !x.compartilhada } : x)));
    } catch {
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  async function handleComecarTreino(tipo: 'treino_avulso' | 'simulado_completo') {
    setIniciandoTreino(true);
    try {
      const qs = await getQuestoesParaTreinoGeral(Array.from(topicosSelecionados), apenasErros);
      if (qs.length === 0) {
        alert('Nenhuma questão bate com esse filtro agora.');
        return;
      }
      // Pedido em 22/set/2026: se todas as questões
      // encontradas vierem do MESMO cargo (ex: filtrou por um
      // concurso específico), a tentativa já nasce marcada "focada"
      // nesse cargo — conta pro desempenho dele. Sem filtro de
      // concurso (ou questões de cargos variados), continua avulsa.
      const idsEncontrados = new Set(qs.map((q) => q.id));
      const cargoIdsEncontrados = new Set(questoes.filter((q) => idsEncontrados.has(q.id)).map((q) => q.cargoId).filter((id): id is string => !!id));
      const cargoIdFocado = cargoIdsEncontrados.size === 1 ? Array.from(cargoIdsEncontrados)[0] : null;
      const tentativa = await iniciarTentativa({
        tipo,
        cargo_id: cargoIdFocado,
        filtros_aplicados: { topico_ids: Array.from(topicosSelecionados), apenas_erros_anteriores: apenasErros, questao_ids: qs.map((q) => q.id), mostrar_feedback_imediato: mostrarFeedbackImediato },
      });
      router.push(`/estudo/tentativas/${tentativa.id}`);
    } catch (error) {
      console.error('Erro iniciando treino/simulado avulso:', error);
      alert('Não deu pra começar agora. Tenta de novo em instantes.');
    } finally {
      setIniciandoTreino(false);
      setModalTreinoAberto(false);
    }
  }

  // Iniciar treino/simulado a partir das questões SELECIONADAS
  // manualmente (checkbox) — pedido em 16/set/2026,
  // diferente do "Montar Treino" que usa o filtro de tópico.
  async function handleComecarTreinoComSelecionadas(tipo: 'treino_avulso' | 'simulado_completo') {
    const ids = Array.from(selecionadas);
    if (ids.length === 0) return;
    setIniciandoTreino(true);
    try {
      const idsSet = new Set(ids);
      const cargoIdsEncontrados = new Set(questoes.filter((q) => idsSet.has(q.id)).map((q) => q.cargoId).filter((id): id is string => !!id));
      const cargoIdFocado = cargoIdsEncontrados.size === 1 ? Array.from(cargoIdsEncontrados)[0] : null;
      const tentativa = await iniciarTentativa({ tipo, cargo_id: cargoIdFocado, filtros_aplicados: { questao_ids: ids, topico_ids: [], apenas_erros_anteriores: false, mostrar_feedback_imediato: mostrarFeedbackImediato } });
      sairDoModoSelecao();
      router.push(`/estudo/tentativas/${tentativa.id}`);
    } catch (error) {
      console.error('Erro iniciando treino/simulado com selecionadas:', error);
      alert('Não deu pra começar agora. Tenta de novo em instantes.');
    } finally {
      setIniciandoTreino(false);
    }
  }

  // Iniciar Treino/Simulado direto do cabeçalho do Banco de Questões,
  // SEM precisar selecionar nada nem aplicar filtro de tópico — pedido
  // em 17/set/2026. Usa o que está VISÍVEL no momento
  // (respeitando busca/matéria/banca/concurso/etc já aplicados),
  // restrito às ativas e vigentes.
  async function handleComecarTreinoComFiltradas(tipo: 'treino_avulso' | 'simulado_completo') {
    const elegiveis = filtradas.filter((q) => q.ativo && q.situacao === 'vigente');
    if (elegiveis.length === 0) {
      alert('Nenhuma questão elegível com o filtro atual.');
      return;
    }
    if (!confirm(`${tipo === 'treino_avulso' ? 'Iniciar treino' : 'Iniciar simulado'} com ${elegiveis.length} questão(ões) — as que estão visíveis agora com o filtro atual?`)) return;
    setIniciandoTreino(true);
    try {
      const tentativa = await iniciarTentativa({
        tipo,
        filtros_aplicados: { questao_ids: elegiveis.map((q) => q.id), topico_ids: [], apenas_erros_anteriores: false, mostrar_feedback_imediato: mostrarFeedbackImediato },
      });
      router.push(`/estudo/tentativas/${tentativa.id}`);
    } catch (error) {
      console.error('Erro iniciando treino/simulado do cabeçalho:', error);
      alert('Não deu pra começar agora. Tenta de novo em instantes.');
    } finally {
      setIniciandoTreino(false);
    }
  }

  function toggleSelecao(id: string) {
    setSelecionadas((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function sairDoModoSelecao() {
    setModoSelecao(false);
    setSelecionadas(new Set());
  }

  async function handleEditarLote() {
    if (!tipoLoteEscolhido) return;
    const ids = Array.from(selecionadas);
    setModalEditarLoteAberto(false);
    setOperacaoLote({ titulo: 'Editando questões em lote', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await atualizarQuestoesEmLote(ids, { tipo: tipoLoteEscolhido }, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      await carregar();
      sairDoModoSelecao();
      setTipoLoteEscolhido('');
    } catch {
      setOperacaoLote((op) => (op ? { ...op, estado: 'erro' } : op));
    } finally {
      setTimeout(() => setOperacaoLote(null), 1500);
    }
  }

  async function handleAtivarDesativarLote(ativo: boolean) {
    const ids = Array.from(selecionadas);
    setOperacaoLote({ titulo: ativo ? 'Ativando questões' : 'Desativando questões', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await atualizarQuestoesEmLote(ids, { ativo }, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      await carregar();
      sairDoModoSelecao();
    } catch {
      setOperacaoLote((op) => (op ? { ...op, estado: 'erro' } : op));
    } finally {
      setTimeout(() => setOperacaoLote(null), 1500);
    }
  }

  async function handleCompartilharLote(compartilhada: boolean) {
    const ids = Array.from(selecionadas);
    setOperacaoLote({ titulo: compartilhada ? 'Compartilhando questões' : 'Removendo do compartilhamento', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await definirCompartilhamentoEmLote(ids, compartilhada, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      await carregar();
      sairDoModoSelecao();
    } catch {
      setOperacaoLote((op) => (op ? { ...op, estado: 'erro' } : op));
    } finally {
      setTimeout(() => setOperacaoLote(null), 1500);
    }
  }

  async function handleVincularTopicoLote() {
    if (!topicoLoteEscolhido) return;
    const ids = Array.from(selecionadas);
    setModalTopicoLoteAberto(false);
    setOperacaoLote({ titulo: 'Vinculando tópico às questões', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await adicionarTopicoEmLote(ids, topicoLoteEscolhido, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      await carregar();
      sairDoModoSelecao();
      setTopicoLoteEscolhido('');
    } catch {
      setOperacaoLote((op) => (op ? { ...op, estado: 'erro' } : op));
    } finally {
      setTimeout(() => setOperacaoLote(null), 1500);
    }
  }

  async function handleExcluirLote() {
    const ids = Array.from(selecionadas);
    if (!confirm(`Excluir ${ids.length} questão(ões) selecionada(s)? Não pode ser desfeito.`)) return;
    setOperacaoLote({ titulo: 'Excluindo questões', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await excluirQuestoesEmLote(ids, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      await carregar();
      sairDoModoSelecao();
    } catch {
      setOperacaoLote((op) => (op ? { ...op, estado: 'erro' } : op));
    } finally {
      setTimeout(() => setOperacaoLote(null), 1500);
    }
  }

  // Geração de gabarito comentado em lote — pedido no item 11/12. Gera
  // sugestão pra cada questão selecionada SEM gabarito ainda, mas só
  // salva depois que o usuário revisar cada uma na tela de revisão.
  async function handleGerarGabaritosLote() {
    const alvos = questoes.filter((q) => selecionadas.has(q.id) && !q.gabarito_comentado);
    if (alvos.length === 0) {
      alert('Nenhuma questão selecionada está sem gabarito comentado.');
      return;
    }
    setGerandoGabaritosLote(true);
    setProgressoGabaritosLote({ processados: 0, total: alvos.length });
    const resultados: { questaoId: string; enunciado: string; sugestao: string; salvo: boolean; erro?: string }[] = [];
    for (let i = 0; i < alvos.length; i++) {
      const q = alvos[i];
      try {
        const resp = await fetch('/api/estudo/gerar-gabarito-comentado', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questaoId: q.id }),
        });
        const resultado = await resp.json();
        if (resultado.ok) {
          resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: resultado.comentario, salvo: false });
        } else {
          resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: '', salvo: false, erro: resultado.motivo || 'Falhou' });
        }
      } catch {
        resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: '', salvo: false, erro: 'Falha de conexão' });
      }
      setProgressoGabaritosLote({ processados: i + 1, total: alvos.length });
    }
    setGerandoGabaritosLote(false);
    setRevisaoGabaritos(resultados);
    sairDoModoSelecao();
  }

  function editarSugestaoRevisao(questaoId: string, texto: string) {
    setRevisaoGabaritos((prev) => (prev ? prev.map((r) => (r.questaoId === questaoId ? { ...r, sugestao: texto } : r)) : prev));
  }

  async function salvarSugestaoRevisao(questaoId: string) {
    const item = revisaoGabaritos?.find((r) => r.questaoId === questaoId);
    if (!item || !item.sugestao.trim()) return;
    try {
      await updateQuestao(questaoId, { gabarito_comentado: item.sugestao.trim() });
      setRevisaoGabaritos((prev) => (prev ? prev.map((r) => (r.questaoId === questaoId ? { ...r, salvo: true } : r)) : prev));
      setQuestoes((prev) => prev.map((q) => (q.id === questaoId ? { ...q, gabarito_comentado: item.sugestao.trim() } : q)));
    } catch {
      alert('Não deu pra salvar essa questão agora.');
    }
  }

  async function salvarTodasSugestoesRevisao() {
    const pendentes = (revisaoGabaritos || []).filter((r) => !r.salvo && !r.erro && r.sugestao.trim());
    for (const item of pendentes) {
      await salvarSugestaoRevisao(item.questaoId);
    }
  }

  function limparFiltros() {
    setBusca('');
    setFiltro('todas');
    setApenasErros(false);
    setTopicosSelecionados(new Set());
    setFiltroConcursoId('todos');
    setFiltroMateriaId('todas');
    setFiltroBanca('todas');
    setFiltroCargoId('todos');
    setFiltroEscolaridade('todas');
    setSemTopicoEspecifico(false);
  }

  const totalAvulsas = questoes.filter((q) => !q.fase_id).length;
  const totalVinculadas = questoes.filter((q) => q.fase_id).length;

  return (
    <div className="pb-24">
      {/* 1. Cabeçalho */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-headline font-extrabold text-2xl">Banco de Questões</h2>
            <span className="bg-primary-container text-on-primary-container text-xs px-2.5 py-0.5 rounded-full font-bold">{questoes.length} disponíveis</span>
          </div>
          <p className="text-on-surface-variant mt-1">Explore, filtre e monte treinos com questões de todos os seus concursos e avulsas.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handleComecarTreinoComFiltradas('treino_avulso')}
            disabled={iniciandoTreino}
            className="px-3.5 py-2 rounded-full bg-primary text-on-primary text-sm font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-lg">bolt</span> Iniciar Treino
          </button>
          <button
            type="button"
            onClick={() => handleComecarTreinoComFiltradas('simulado_completo')}
            disabled={iniciandoTreino}
            className="px-3.5 py-2 rounded-full bg-secondary text-on-secondary text-sm font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-lg">assignment</span> Iniciar Simulado
          </button>
          <button
            type="button"
            onClick={() => (modoSelecao ? sairDoModoSelecao() : setModoSelecao(true))}
            className={`px-3.5 py-2 rounded-full border text-sm font-bold flex items-center gap-1.5 transition-colors ${modoSelecao ? 'bg-primary-container border-primary-container text-on-primary-container' : 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}`}
          >
            <span className="material-symbols-outlined text-lg">{modoSelecao ? 'close' : 'checklist'}</span> {modoSelecao ? 'Cancelar' : 'Selecionar'}
          </button>
          <Link href="/estudo/desempenho" className="px-3.5 py-2 rounded-full border border-outline-variant text-on-surface-variant text-sm font-bold flex items-center gap-1.5 hover:bg-surface-container-low transition-colors">
            <span className="material-symbols-outlined text-lg">analytics</span> Ver Desempenho
          </Link>
          <Link href="/estudo/recorrencia" className="px-3.5 py-2 rounded-full border border-outline-variant text-on-surface-variant text-sm font-bold flex items-center gap-1.5 hover:bg-surface-container-low transition-colors">
            <span className="material-symbols-outlined text-lg">query_stats</span> Recorrência
          </Link>
          <Link href="/estudo/acervo-compartilhado" className="px-3.5 py-2 rounded-full border border-outline-variant text-on-surface-variant text-sm font-bold flex items-center gap-1.5 hover:bg-surface-container-low transition-colors">
            <span className="material-symbols-outlined text-lg">group</span> Acervo Compartilhado
          </Link>
          <Link href="/estudo/importar-prova" className="px-4 py-2 rounded-full text-on-secondary-container bg-secondary-container hover:opacity-90 shadow-sm transition-all active:scale-95 text-sm font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-lg">upload_file</span> Importar Prova
          </Link>
          <Link href="/estudo/questoes/nova" className="px-4 py-2 rounded-full text-on-primary bg-primary hover:opacity-90 shadow-sm transition-all active:scale-95 text-sm font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-lg">add</span> Nova Questão
          </Link>
        </div>
      </div>

      {/* 2. Busca + pílulas + toggle "só as que errei" */}
      <div className="bg-surface-container-lowest p-5 rounded-xl shadow-sm border border-outline-variant/20 mb-6 space-y-4">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3 top-2.5 text-outline text-lg">search</span>
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar no enunciado..."
              className="w-full rounded-full bg-surface-container-low border border-transparent focus:border-secondary focus:ring-1 focus:ring-secondary pl-10 pr-4 py-2.5 outline-none transition-all"
            />
          </div>
          <div className="flex gap-1 p-1 rounded-full bg-surface-container-low w-fit">
            {(
              [
                { key: 'todas', label: `Todas (${questoes.length})` },
                { key: 'avulsas', label: `Avulsas (${totalAvulsas})` },
                { key: 'vinculadas', label: `Vinculadas (${totalVinculadas})` },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFiltro(f.key)}
                className={`px-4 py-1.5 rounded-full font-bold text-sm transition-colors whitespace-nowrap ${filtro === f.key ? 'bg-primary text-on-primary' : 'text-on-surface-variant'}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setApenasErros((v) => !v)}
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-full border transition-colors ${apenasErros ? 'bg-tertiary-container/40 border-tertiary/40' : 'bg-surface-container-low border-transparent'}`}
          >
            <span className="flex items-center gap-2 text-sm font-bold">
              <span className="material-symbols-outlined text-error text-lg">crisis_alert</span> Só as que errei antes
            </span>
            <span className={`w-10 h-5 rounded-full p-0.5 flex items-center transition-colors ${apenasErros ? 'bg-primary justify-end' : 'bg-surface-container-high justify-start'}`}>
              <span className="w-4 h-4 bg-white rounded-full shadow-sm" />
            </span>
          </button>
        </div>

        {/* Filtros comuns — Concurso, Banca, Cargo, Escolaridade */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <select value={filtroConcursoId} onChange={(e) => setFiltroConcursoId(e.target.value)} className="bg-surface-container-low border border-transparent rounded-full px-3 py-1.5 text-xs font-bold text-on-surface-variant">
            <option value="todos">Todos os concursos</option>
            {opcoesConcurso.map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}
          </select>
          <select value={filtroMateriaId} onChange={(e) => setFiltroMateriaId(e.target.value)} className="bg-surface-container-low border border-transparent rounded-full px-3 py-1.5 text-xs font-bold text-on-surface-variant">
            <option value="todas">Todas as matérias</option>
            {opcoesMateria.map(([id, texto]) => (
              <option key={id} value={id}>{texto}</option>
            ))}
          </select>
          <select value={filtroBanca} onChange={(e) => setFiltroBanca(e.target.value)} className="bg-surface-container-low border border-transparent rounded-full px-3 py-1.5 text-xs font-bold text-on-surface-variant">
            <option value="todas">Todas as bancas</option>
            {opcoesBanca.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <select value={filtroCargoId} onChange={(e) => setFiltroCargoId(e.target.value)} className="bg-surface-container-low border border-transparent rounded-full px-3 py-1.5 text-xs font-bold text-on-surface-variant">
            <option value="todos">Todos os cargos</option>
            {opcoesCargo.map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}
          </select>
          <select value={filtroEscolaridade} onChange={(e) => setFiltroEscolaridade(e.target.value)} className="bg-surface-container-low border border-transparent rounded-full px-3 py-1.5 text-xs font-bold text-on-surface-variant">
            <option value="todas">Toda escolaridade</option>
            {opcoesEscolaridade.map((esc) => (
              <option key={esc} value={esc}>{esc}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSemTopicoEspecifico((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors ${semTopicoEspecifico ? 'bg-tertiary-container/60 text-on-tertiary-container' : 'bg-surface-container-low text-on-surface-variant'}`}
            title="Questões marcadas só no nível da disciplina, sem um subtópico específico"
          >
            <span className="material-symbols-outlined text-sm">sell</span> Sem subtópico específico
          </button>
        </div>
      </div>

      {/* 3. Painel de filtro por matéria/tópico */}
      {/* Pedido em 17/set/2026: o painel só aparece depois
          de escolher Concurso E Cargo específicos — antes ficava
          visível sempre, com tudo misturado. */}
      {filtroConcursoId === 'todos' || filtroCargoId === 'todos' ? (
        <div className="bg-surface-container-low/60 border-2 border-dashed border-outline-variant/60 rounded-xl p-5 text-center text-on-surface-variant text-sm mb-6">
          Escolha um <strong>concurso</strong> e um <strong>cargo</strong> nos filtros acima pra ver as matérias e tópicos dele aqui.
        </div>
      ) : (
        gruposDisciplina.length > 0 && (
        <div className="bg-surface-container-lowest p-6 rounded-xl shadow-sm border border-outline-variant/20 mb-6">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="font-headline font-bold text-lg flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">account_tree</span> Matérias &amp; Tópicos por Concurso
            </h3>
            {topicosSelecionados.size > 0 && (
              <button type="button" onClick={() => setTopicosSelecionados(new Set())} className="text-xs font-bold text-on-surface-variant bg-surface-container px-3 py-1 rounded-full">
                {topicosSelecionados.size} filtro(s) selecionado(s) · limpar
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {gruposDisciplina.map((g) => (
              <div key={g.disciplinaId} className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/20">
                <button type="button" onClick={() => toggleDisciplina(g.disciplinaId)} className="w-full flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-primary font-bold text-sm text-left min-w-0">
                    <span className="material-symbols-outlined text-lg shrink-0">{disciplinasAbertas.has(g.disciplinaId) ? 'expand_more' : 'chevron_right'}</span>
                    <span className="truncate">{g.texto}</span>
                    <span className="text-xs text-outline font-bold bg-surface-container-lowest px-2 py-0.5 rounded-full border border-surface-container-high shrink-0">
                      ({g.quantidadeQuestoes})
                    </span>
                  </span>
                  <span
                    className="text-xs bg-primary-container text-on-primary-container font-bold px-2 py-0.5 rounded-full truncate max-w-full sm:max-w-[160px]"
                    title={g.cargoNome || 'Avulsa/Reaproveitável'}
                  >
                    {g.cargoNome || 'Avulsa/Reaproveitável'}
                  </span>
                </button>
                {disciplinasAbertas.has(g.disciplinaId) && (
                  <div className="mt-3 pl-6 space-y-2">
                    {g.filhos.map((t) => (
                      <label key={t.id} className="flex items-center gap-2.5 cursor-pointer select-none text-sm">
                        <input type="checkbox" checked={topicosSelecionados.has(t.id)} onChange={() => toggleTopico(t.id)} className="w-4 h-4 rounded text-primary" />
                        <span className={topicosSelecionados.has(t.id) ? 'text-on-surface font-semibold' : 'text-on-surface-variant'}>{t.texto}</span>
                        {t.foraDoEdital && (
                          <span className="text-[10px] font-bold bg-tertiary-container/60 text-on-tertiary-container px-1.5 py-0.5 rounded-full" title="Criado pela IA — não estava no edital original">
                            Fora do Edital
                          </span>
                        )}
                        <span className="text-xs text-outline ml-auto font-bold bg-surface-container-lowest px-2 py-0.5 rounded-full border border-surface-container-high">
                          ({t.quantidadeQuestoes})
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        )
      )}

      {/* 4. Barra de resumo + Montar Treino */}
      {mostrarBarraTreino && (
        <div className="bg-tertiary-container/40 border-2 border-tertiary/30 p-4 md:p-5 rounded-xl mb-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-primary shadow-sm shrink-0">
              <span className="material-symbols-outlined">search_check</span>
            </div>
            <div>
              <span className="font-headline font-bold block text-primary">{questoesElegiveisTreino.length} questões encontradas</span>
              <span className="text-sm">
                Filtradas por: {topicosSelecionados.size > 0 ? Array.from(topicosSelecionados).map(nomeTopico).filter(Boolean).join(' + ') : 'todos os tópicos'}
                {apenasErros ? ' + Só erros' : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            disabled={questoesElegiveisTreino.length === 0}
            onClick={() => setModalTreinoAberto(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-primary text-on-primary px-5 py-2.5 rounded-full text-sm font-bold shadow-md active:scale-95 transition-all disabled:opacity-40"
          >
            <span className="material-symbols-outlined">bolt</span> Montar Treino com essas questões ({questoesElegiveisTreino.length})
          </button>
        </div>
      )}

      {/* 5. Lista de questões */}
      {loading ? (
        <p className="text-on-surface-variant text-center py-12">Carregando...</p>
      ) : !algumFiltroAtivo ? (
        <div className="flex flex-col items-center justify-center py-16 bg-surface-container-low rounded-2xl border-2 border-dashed border-outline-variant space-y-3">
          <span className="material-symbols-outlined text-6xl text-outline">filter_alt</span>
          <p className="font-headline font-bold text-outline text-center px-6">Escolha um filtro acima (concurso, matéria, banca, busca...) pra ver as questões.</p>
        </div>
      ) : filtradas.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-surface-container-low rounded-2xl border-2 border-dashed border-outline-variant space-y-3">
          <span className="material-symbols-outlined text-6xl text-outline">quiz</span>
          <p className="font-headline font-bold text-outline text-center px-6">
            {questoes.length === 0 ? 'Nenhuma questão no banco ainda.' : 'Nenhuma questão bate com esse filtro. Tenta afrouxar um pouco?'}
          </p>
          {questoes.length > 0 && (
            <button type="button" onClick={limparFiltros} className="bg-surface-container-lowest hover:bg-primary-container text-primary px-5 py-2.5 rounded-full text-sm font-bold shadow-sm border border-outline-variant/40 transition-colors">
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtradas.map((q) => {
            const info = TIPO_INFO[q.tipo] || TIPO_INFO.multipla_escolha;
            const stats = estatisticas[q.id];
            const nomesTopicos = q.topicoIds.map(nomeTopico).filter((t): t is string => !!t);
            return (
              <div key={q.id} className={`p-4 rounded-xl bg-surface-container-lowest border space-y-3 ${selecionadas.has(q.id) ? 'border-primary ring-2 ring-primary/30' : info.borda}`}>
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-2">
                  {modoSelecao && (
                    <input
                      type="checkbox"
                      checked={selecionadas.has(q.id)}
                      onChange={() => toggleSelecao(q.id)}
                      className="w-5 h-5 mt-1 rounded text-primary shrink-0"
                    />
                  )}
                  <Link href={modoSelecao ? '#' : `/estudo/questoes/${q.id}/editar`} onClick={modoSelecao ? (e) => { e.preventDefault(); toggleSelecao(q.id); } : undefined} className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <span className="text-xs font-bold text-outline bg-surface-container px-2 py-0.5 rounded-full">Q-{q.numero_sequencial}</span>
                      <BadgeEstudo variante="destaque">{info.label}</BadgeEstudo>
                      {q.situacao === 'anulada' && <BadgeEstudo variante="atencao">Anulada</BadgeEstudo>}
                      {!q.ativo && <BadgeEstudo variante="neutro">Inativa</BadgeEstudo>}
                      {q.fase_id ? (
                        <BadgeEstudo variante="info" icon="link">
                          Vinculada: {q.concursoNome || 'Prova excluída'}
                          {q.cargoNome ? ` · ${q.cargoNome}` : ''}
                        </BadgeEstudo>
                      ) : (
                        <BadgeEstudo variante="sucesso">Avulsa</BadgeEstudo>
                      )}
                      {q.compartilhada && <BadgeEstudo variante="info" icon="group">Compartilhada</BadgeEstudo>}
                      {correspondencias[q.id] && correspondencias[q.id].length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setPainelDuplicidadeAberto(q.id);
                          }}
                        >
                          <BadgeEstudo variante={correspondencias[q.id].some((c) => c.classificacao === 'duplicada') ? 'perigo' : 'atencao'} icon="repeat">
                            {correspondencias[q.id].some((c) => c.classificacao === 'duplicada') ? 'Duplicada' : 'Possível duplicada'} · {correspondencias[q.id].length}
                          </BadgeEstudo>
                        </button>
                      )}
                      {q.gabaritoLetra && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleGabarito(q.id);
                          }}
                          className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-secondary text-on-secondary flex items-center gap-1"
                          title={gabaritosVisiveis.has(q.id) ? 'Ocultar gabarito' : 'Ver gabarito'}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
                            {gabaritosVisiveis.has(q.id) ? 'visibility_off' : 'visibility'}
                          </span>
                          {gabaritosVisiveis.has(q.id) ? `Gabarito: ${q.gabaritoLetra}` : 'Ver gabarito'}
                        </button>
                      )}
                    </div>
                    <p className="text-on-surface truncate">{q.enunciado}</p>
                  </Link>
                  <div className="flex items-center gap-1 shrink-0 self-end md:self-start">
                    <button
                      onClick={() => handleAlternarCompartilhamento(q)}
                      className={`p-2 rounded-full hover:bg-surface-container-high transition-all ${q.compartilhada ? 'text-secondary' : 'text-on-surface-variant'}`}
                      title={q.compartilhada ? 'Parar de compartilhar' : 'Compartilhar essa questão com outros usuários'}
                    >
                      <span className="material-symbols-outlined text-sm">{q.compartilhada ? 'group' : 'group_off'}</span>
                    </button>
                    <button
                      onClick={() => setModalAmigoQuestaoIds([q.id])}
                      className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-all"
                      title="Compartilhar com um amigo específico"
                    >
                      <span className="material-symbols-outlined text-sm">person_add</span>
                    </button>
                    <button
                      onClick={() => handleAlternarAtivo(q)}
                      className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-all"
                      title={q.ativo ? 'Desativar (some do treino, mas continua no banco)' : 'Reativar'}
                    >
                      <span className="material-symbols-outlined text-sm">{q.ativo ? 'visibility_off' : 'visibility'}</span>
                    </button>
                    <button onClick={() => handleExcluir(q.id)} disabled={excluindo === q.id} className="p-2 rounded-full hover:bg-error-container text-error transition-all" title="Excluir do banco">
                      <span className="material-symbols-outlined text-sm">delete</span>
                    </button>
                  </div>
                </div>
                {(nomesTopicos.length > 0 || stats) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-surface-container-high text-xs">
                    {nomesTopicos.length > 0 ? (
                      <span className="text-on-surface-variant">🏷️ {nomesTopicos.join(' · ')}</span>
                    ) : (
                      <span />
                    )}
                    {stats && stats.respondidas > 0 && (
                      <span className="bg-surface-container-low px-3 py-1 rounded-full text-secondary font-bold">
                        📊 Respondida {stats.respondidas}x · {stats.corretas} acerto(s)
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de confirmação de treino */}
      {modalTreinoAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setModalTreinoAberto(false)}>
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-primary-container flex items-center justify-center text-primary text-2xl">🎯</div>
                <h3 className="font-headline font-bold text-lg">Confirmar Treino ou Simulado</h3>
              </div>
              <button onClick={() => setModalTreinoAberto(false)} className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <div className="bg-surface-container-low rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-on-surface-variant text-sm">Quantidade selecionada:</span>
                <span className="font-headline font-bold text-lg text-primary">{questoesElegiveisTreino.length} questões</span>
              </div>
              {topicosSelecionados.size > 0 && (
                <div className="pt-2 border-t border-outline-variant/20">
                  <span className="text-xs font-bold text-outline uppercase block mb-1">Tópicos incluídos</span>
                  <ul className="text-sm space-y-0.5">
                    {Array.from(topicosSelecionados)
                      .map(nomeTopico)
                      .filter(Boolean)
                      .map((t, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-primary" /> {t}
                        </li>
                      ))}
                  </ul>
                </div>
              )}
              {apenasErros && (
                <div className="flex items-center gap-2 text-sm bg-tertiary-container/40 p-2 rounded-lg font-bold">
                  <span className="material-symbols-outlined text-error text-lg">check_circle</span> Modo &quot;Só erros anteriores&quot; ativado
                </div>
              )}
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer bg-surface-container-low p-3 rounded-lg">
              <input type="checkbox" checked={mostrarFeedbackImediato} onChange={(e) => setMostrarFeedbackImediato(e.target.checked)} className="w-4 h-4 rounded text-primary" />
              <span className="text-sm">Exibir gabarito e desempenho durante o treino (senão, só no resultado final)</span>
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <button type="button" onClick={() => setModalTreinoAberto(false)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
                Cancelar
              </button>
              <button type="button" onClick={() => handleComecarTreino('treino_avulso')} disabled={iniciandoTreino} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-60">
                {iniciandoTreino ? 'Iniciando...' : 'Iniciar Treino 🚀'}
              </button>
              <button type="button" onClick={() => handleComecarTreino('simulado_completo')} disabled={iniciandoTreino} className="flex-1 bg-secondary text-on-secondary font-bold py-3 rounded-full disabled:opacity-60">
                {iniciandoTreino ? 'Iniciando...' : 'Iniciar Simulado 📋'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barra flutuante de ações em lote */}
      {modoSelecao && selecionadas.size > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-surface-container-lowest rounded-full shadow-xl border border-outline-variant/30 px-5 py-3 flex items-center gap-3 flex-wrap justify-center max-w-[95vw]">
          <span className="font-bold text-sm whitespace-nowrap">{selecionadas.size} selecionada(s)</span>
          <div className="h-6 w-px bg-outline-variant/30" />
          <button type="button" onClick={() => setModalEditarLoteAberto(true)} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold whitespace-nowrap">
            ✏️ Editar em Lote
          </button>
          <div className="h-6 w-px bg-outline-variant/30" />
          <button type="button" onClick={() => handleComecarTreinoComSelecionadas('treino_avulso')} disabled={iniciandoTreino} className="px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold whitespace-nowrap disabled:opacity-60">
            🚀 Iniciar Treino
          </button>
          <button type="button" onClick={() => handleComecarTreinoComSelecionadas('simulado_completo')} disabled={iniciandoTreino} className="px-3 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold whitespace-nowrap disabled:opacity-60">
            📋 Iniciar Simulado
          </button>
          <div className="h-6 w-px bg-outline-variant/30" />
          <button type="button" onClick={() => handleAtivarDesativarLote(true)} className="px-3 py-1.5 rounded-full bg-secondary-container/50 text-on-secondary-container text-xs font-bold whitespace-nowrap">
            Ativar
          </button>
          <button type="button" onClick={() => handleAtivarDesativarLote(false)} className="px-3 py-1.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-bold whitespace-nowrap">
            Desativar
          </button>
          <button type="button" onClick={() => handleCompartilharLote(true)} className="px-3 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold whitespace-nowrap">
            Compartilhar
          </button>
          <button type="button" onClick={() => handleCompartilharLote(false)} className="px-3 py-1.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-bold whitespace-nowrap">
            Parar de compartilhar
          </button>
          <button type="button" onClick={() => setModalAmigoQuestaoIds(Array.from(selecionadas))} className="px-3 py-1.5 rounded-full bg-secondary-container/60 text-on-secondary-container text-xs font-bold whitespace-nowrap">
            Compartilhar com amigo
          </button>
          <button type="button" onClick={() => setModalTopicoLoteAberto(true)} className="px-3 py-1.5 rounded-full bg-primary-container/60 text-on-primary-container text-xs font-bold whitespace-nowrap">
            Vincular a um tópico
          </button>
          <button type="button" onClick={handleGerarGabaritosLote} disabled={gerandoGabaritosLote} className="px-3 py-1.5 rounded-full bg-tertiary-container/60 text-on-tertiary-container text-xs font-bold whitespace-nowrap disabled:opacity-60">
            {gerandoGabaritosLote ? 'Gerando...' : '✨ Gerar gabaritos com IA'}
          </button>
          <button type="button" onClick={handleExcluirLote} className="px-3 py-1.5 rounded-full bg-error-container/60 text-on-error-container text-xs font-bold whitespace-nowrap">
            Excluir
          </button>
        </div>
      )}

      {/* Modal de editar em lote */}
      {modalEditarLoteAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setModalEditarLoteAberto(false)}>
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-headline font-bold text-lg">Editar {selecionadas.size} questão(ões) em lote</h3>
            <div>
              <label className="text-sm font-bold text-on-surface-variant block mb-2">Tipo de Questão</label>
              <select value={tipoLoteEscolhido} onChange={(e) => setTipoLoteEscolhido(e.target.value as TipoQuestao)} className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2.5 text-sm">
                <option value="">Escolha o novo tipo...</option>
                <option value="multipla_escolha">Múltipla Escolha</option>
                <option value="certo_errado">Certo/Errado</option>
                <option value="discursiva">Discursiva</option>
              </select>
              <p className="text-xs text-on-surface-variant mt-2">
                Isso só troca a classificação do tipo — não altera as alternativas já cadastradas. Confira cada questão depois se elas tinham alternativas de um formato diferente.
              </p>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setModalEditarLoteAberto(false)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
                Cancelar
              </button>
              <button type="button" onClick={handleEditarLote} disabled={!tipoLoteEscolhido} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-50">
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de vincular tópico em lote */}
      {modalTopicoLoteAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setModalTopicoLoteAberto(false)}>
          <div className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-headline font-bold text-lg">Vincular {selecionadas.size} questão(ões) a um tópico</h3>
            <p className="text-sm text-on-surface-variant">Isso adiciona o tópico escolhido — não remove os tópicos que essas questões já tinham.</p>
            <select value={topicoLoteEscolhido} onChange={(e) => setTopicoLoteEscolhido(e.target.value)} className="w-full bg-surface-container-low border border-outline-variant/40 rounded-lg px-3 py-2.5 text-sm">
              <option value="">Escolha um tópico...</option>
              {gruposDisciplina.map((g) => (
                <optgroup key={g.disciplinaId} label={`${g.texto} (${g.cargoNome || 'Avulsa'})`}>
                  {g.filhos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.texto}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <div className="flex gap-3">
              <button type="button" onClick={() => setModalTopicoLoteAberto(false)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
                Cancelar
              </button>
              <button type="button" onClick={handleVincularTopicoLote} disabled={!topicoLoteEscolhido} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-50">
                Vincular
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Progresso da operação em lote */}
      {operacaoLote && (
        <div className="fixed bottom-4 right-4 z-50 w-80 max-w-[90vw]">
          <BarraProgressoLote titulo={operacaoLote.titulo} processados={operacaoLote.processados} total={operacaoLote.total} unidade="questões" estado={operacaoLote.estado} mensagemErro="Algo deu errado — tenta de novo." />
        </div>
      )}
      {/* Progresso da geração de gabaritos em lote */}
      {gerandoGabaritosLote && (
        <div className="fixed bottom-4 right-4 z-50 w-80 max-w-[90vw]">
          <BarraProgressoLote titulo="Gerando gabaritos comentados com IA" processados={progressoGabaritosLote.processados} total={progressoGabaritosLote.total} unidade="questões" estado="processando" />
        </div>
      )}

      {/* Revisão dos gabaritos gerados em lote — nada foi salvo ainda */}
      {revisaoGabaritos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setRevisaoGabaritos(null)}>
          <div className="bg-surface-container-lowest w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg">Revisar gabaritos gerados ({revisaoGabaritos.length})</h3>
              <button onClick={() => setRevisaoGabaritos(null)} className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <p className="text-sm text-on-surface-variant">Revise e edite cada sugestão antes de salvar — nada foi gravado ainda.</p>
            <div className="space-y-4">
              {revisaoGabaritos.map((r) => (
                <div key={r.questaoId} className={`rounded-xl border p-4 space-y-2 ${r.salvo ? 'border-secondary/40 bg-secondary-container/10' : r.erro ? 'border-error/30 bg-error-container/10' : 'border-outline-variant/30'}`}>
                  <p className="text-sm font-semibold line-clamp-2">{r.enunciado}</p>
                  {r.erro ? (
                    <p className="text-xs text-error">{r.erro}</p>
                  ) : (
                    <>
                      <textarea
                        value={r.sugestao}
                        onChange={(e) => editarSugestaoRevisao(r.questaoId, e.target.value)}
                        disabled={r.salvo}
                        rows={4}
                        className="w-full bg-surface-container-low border border-outline-variant/30 rounded-lg p-3 text-sm disabled:opacity-70"
                      />
                      <div className="flex justify-end">
                        {r.salvo ? (
                          <span className="text-xs font-bold text-secondary flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">check_circle</span> Salvo
                          </span>
                        ) : (
                          <button type="button" onClick={() => salvarSugestaoRevisao(r.questaoId)} className="px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold">
                            Salvar essa
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-3 pt-2 sticky bottom-0 bg-surface-container-lowest">
              <button type="button" onClick={() => setRevisaoGabaritos(null)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">
                Fechar
              </button>
              <button type="button" onClick={salvarTodasSugestoesRevisao} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full">
                Salvar todas
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Painel de correspondências de duplicidade/recorrência */}
      {painelDuplicidadeAberto && correspondencias[painelDuplicidadeAberto] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setPainelDuplicidadeAberto(null)}>
          <div className="bg-surface-container-lowest w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-headline font-bold text-lg">Questões recorrentes encontradas</h3>
                <p className="text-xs text-on-surface-variant mt-1">
                  Bancas frequentemente reaproveitam enunciados entre provas — isso é recorrência normal, não necessariamente erro de cadastro.
                </p>
              </div>
              <button onClick={() => setPainelDuplicidadeAberto(null)} className="w-8 h-8 rounded-full bg-surface-container-low flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>
            <div className="space-y-3">
              {correspondencias[painelDuplicidadeAberto].map((c, i) => (
                <Link key={i} href={`/estudo/questoes/${c.questaoId}/editar`} className="block bg-surface-container-low rounded-xl p-4 hover:bg-surface-container transition-colors">
                  <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
                    <BadgeEstudo variante={c.classificacao === 'duplicada' ? 'perigo' : 'atencao'}>{c.percentual}% parecida</BadgeEstudo>
                    {c.avulsa ? (
                      <span className="text-on-surface-variant font-bold">Cadastrada por você (avulsa)</span>
                    ) : (
                      <span className="text-on-surface-variant">
                        {c.banca && <strong>Banca {c.banca}</strong>}
                        {c.concursoNome ? ` · ${c.concursoNome}` : ''}
                        {c.cargoNome ? ` · ${c.cargoNome}` : ''}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-on-surface line-clamp-2 border-l-2 border-outline-variant/40 pl-2">{c.enunciado}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {modalAmigoQuestaoIds && <CompartilharComAmigoModal questaoIds={modalAmigoQuestaoIds} onFechar={() => setModalAmigoQuestaoIds(null)} />}
    </div>
  );
}
