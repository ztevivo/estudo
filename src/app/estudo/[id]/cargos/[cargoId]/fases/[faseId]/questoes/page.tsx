'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, BarraProgressoLote } from '@/components/ui';
import { TrilhaEstudo } from '@/components/estudo/TrilhaEstudo';
import { TopicoPicker } from '@/components/estudo/TopicoPicker';
import {
  getFaseById, getCargoById, getConcursoById, getQuestoes, getQuestaoCompleta, deleteQuestao, duplicateQuestao, updateQuestao, iniciarTentativa, getAlternativasPorQuestaoIds,
  definirCompartilhamentoEmLote, atualizarQuestoesEmLote, adicionarTopicoEmLote, excluirQuestoesEmLote, getConteudoProgramatico, montarArvoreConteudo,
} from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Fase, Questao, QuestaoAlternativa, TipoQuestao, ConteudoItemComFilhos } from '@/types/estudo';

const TIPO_INFO: Record<string, { label: string; bg: string; texto: string; borda: string }> = {
  multipla_escolha: { label: 'Múltipla Escolha', bg: 'bg-secondary-container/30', texto: 'text-secondary', borda: 'border-secondary/20' },
  certo_errado: { label: 'Certo/Errado', bg: 'bg-tertiary-container/30', texto: 'text-tertiary', borda: 'border-tertiary/20' },
  discursiva: { label: 'Discursiva', bg: 'bg-primary-container/30', texto: 'text-primary', borda: 'border-primary/20' },
};

export default function ListaQuestoesPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const router = useRouter();
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [questoes, setQuestoes] = useState<Questao[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [processando, setProcessando] = useState<string | null>(null);
  const [iniciandoSimulado, setIniciandoSimulado] = useState(false);
  // Compartilhar a prova inteira de uma vez — pedido em
  // 16/set/2026: antes só dava pra compartilhar questão por questão
  // no Banco de Questões.
  const [compartilhandoProva, setCompartilhandoProva] = useState(false);
  const [progressoCompartilhar, setProgressoCompartilhar] = useState({ processados: 0, total: 0 });

  const [busca, setBusca] = useState('');
  const [somenteAtivas, setSomenteAtivas] = useState(false);

  // Gabarito com "olho" — pedido em 31/ago/2026: mostrar
  // qual é a alternativa correta (já existia no Banco de Questões, não
  // aqui dentro da prova), mas escondido por padrão pra não revelar
  // sem querer enquanto estuda — só aparece se a pessoa clicar.
  const [alternativasPorQuestao, setAlternativasPorQuestao] = useState<Record<string, QuestaoAlternativa[]>>({});
  const [gabaritosVisiveis, setGabaritosVisiveis] = useState<Set<string>>(new Set());

  // Seleção múltipla e ações em lote — pedido em
  // 17/set/2026: as mesmas funções úteis do Banco de Questões geral
  // (editar tipo, vincular tópico, gerar gabaritos com IA, excluir,
  // compartilhar, iniciar treino/simulado com uma parte só) também
  // fazem sentido aqui dentro da prova, pra corrigir o que já foi
  // importado sem precisar ir pro Banco de Questões geral.
  const [modoSelecao, setModoSelecao] = useState(false);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [operacaoLote, setOperacaoLote] = useState<{ titulo: string; processados: number; total: number; estado: 'processando' | 'concluido' | 'erro' } | null>(null);
  const [modalEditarTipoAberto, setModalEditarTipoAberto] = useState(false);
  const [tipoLoteEscolhido, setTipoLoteEscolhido] = useState<TipoQuestao | ''>('');
  const [modalTopicoAberto, setModalTopicoAberto] = useState(false);
  const [arvoreConteudo, setArvoreConteudo] = useState<ConteudoItemComFilhos[]>([]);
  const [topicoLoteEscolhido, setTopicoLoteEscolhido] = useState<string | null>(null);
  const [gerandoGabaritosLote, setGerandoGabaritosLote] = useState(false);
  const [revisaoGabaritos, setRevisaoGabaritos] = useState<{ questaoId: string; enunciado: string; sugestao: string; salvo: boolean; erro?: string }[] | null>(null);
  const [iniciandoComSelecionadas, setIniciandoComSelecionadas] = useState(false);

  const carregar = useCallback(async () => {
    const [f, qs, cg] = await Promise.all([getFaseById(params.faseId), getQuestoes(params.faseId), getCargoById(params.cargoId)]);
    setFase(f);
    setQuestoes(qs);
    setCargo(cg);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    setAlternativasPorQuestao(await getAlternativasPorQuestaoIds(qs.map((q) => q.id)));
    setArvoreConteudo(montarArvoreConteudo(await getConteudoProgramatico(params.cargoId)));
    setLoading(false);
  }, [params.faseId, params.cargoId]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!menuId) return;
    const fechar = () => setMenuId(null);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuId]);

  const questoesFiltradas = useMemo(() => {
    return questoes.filter((q) => {
      if (somenteAtivas && (!q.ativo || q.situacao === 'anulada')) return false;
      if (busca.trim() && !q.enunciado.toLowerCase().includes(busca.trim().toLowerCase())) return false;
      return true;
    });
  }, [questoes, busca, somenteAtivas]);

  async function handleToggleAtiva(q: Questao) {
    setProcessando(q.id);
    try {
      await updateQuestao(q.id, { ativo: !q.ativo });
      setQuestoes((prev) => prev.map((item) => (item.id === q.id ? { ...item, ativo: !item.ativo } : item)));
    } catch (err) {
      console.error('Erro ao mudar ativa/desativada:', err);
      alert('Não deu pra mudar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  function toggleGabarito(questaoId: string) {
    setGabaritosVisiveis((prev) => {
      const novo = new Set(prev);
      if (novo.has(questaoId)) novo.delete(questaoId);
      else novo.add(questaoId);
      return novo;
    });
  }

  async function handleDuplicar(q: Questao) {
    setMenuId(null);
    setProcessando(q.id);
    try {
      const completa = await getQuestaoCompleta(q.id);
      if (completa) await duplicateQuestao(completa);
      await carregar();
    } catch (err) {
      console.error('Erro ao duplicar questão:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleExcluir(q: Questao) {
    setMenuId(null);
    if (!confirm('Excluir essa questão? Isso apaga também as alternativas e o histórico dela.')) return;
    setProcessando(q.id);
    try {
      await deleteQuestao(q.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir questão:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleIniciarSimulado() {
    const vigentes = questoes.filter((q) => q.situacao === 'vigente' && q.ativo).sort((a, b) => (a.numero_na_prova ?? 0) - (b.numero_na_prova ?? 0));
    if (vigentes.length === 0) {
      alert('Não tem nenhuma questão vigente cadastrada nessa fase ainda.');
      return;
    }
    setIniciandoSimulado(true);
    try {
      const tentativa = await iniciarTentativa({
        tipo: 'simulado_completo',
        cargo_id: params.cargoId,
        fase_id: params.faseId,
        filtros_aplicados: {
          cargo_id: params.cargoId,
          topico_ids: [],
          apenas_erros_anteriores: false,
          questao_ids: vigentes.map((q) => q.id),
        },
      });
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}/tentativas/${tentativa.id}`);
    } catch (err) {
      console.error('Erro ao iniciar simulado:', err);
      alert('Não deu pra iniciar agora. Tenta de novo em instantes.');
      setIniciandoSimulado(false);
    }
  }

  const todasCompartilhadas = questoes.length > 0 && questoes.every((q) => q.compartilhada);

  async function handleCompartilharProvaInteira() {
    if (questoes.length === 0) {
      alert('Não tem nenhuma questão cadastrada nessa prova ainda.');
      return;
    }
    const vaiCompartilhar = !todasCompartilhadas;
    if (vaiCompartilhar && !confirm(`Compartilhar todas as ${questoes.length} questão(ões) dessa prova? Outros usuários vão poder ver o conteúdo (enunciado/alternativas/gabarito), nunca seu histórico ou desempenho.`)) return;
    setCompartilhandoProva(true);
    setProgressoCompartilhar({ processados: 0, total: questoes.length });
    try {
      await definirCompartilhamentoEmLote(questoes.map((q) => q.id), vaiCompartilhar, (processados, total) => setProgressoCompartilhar({ processados, total }));
      setQuestoes((prev) => prev.map((q) => ({ ...q, compartilhada: vaiCompartilhar })));
    } catch (err) {
      console.error('Erro ao compartilhar prova inteira:', err);
      alert('Não deu pra compartilhar tudo agora. Tenta de novo em instantes.');
    } finally {
      setCompartilhandoProva(false);
    }
  }

  function sairDoModoSelecao() {
    setModoSelecao(false);
    setSelecionadas(new Set());
  }

  function toggleSelecao(id: string) {
    setSelecionadas((prev) => {
      const novo = new Set(prev);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function handleEditarTipoLote() {
    if (!tipoLoteEscolhido) return;
    const ids = Array.from(selecionadas);
    setModalEditarTipoAberto(false);
    setOperacaoLote({ titulo: 'Editando tipo em lote', processados: 0, total: ids.length, estado: 'processando' });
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

  async function handleVincularTopicoLote() {
    if (!topicoLoteEscolhido) return;
    const ids = Array.from(selecionadas);
    setModalTopicoAberto(false);
    setOperacaoLote({ titulo: 'Vinculando ao tópico', processados: 0, total: ids.length, estado: 'processando' });
    try {
      await adicionarTopicoEmLote(ids, topicoLoteEscolhido, (processados, total) => setOperacaoLote((op) => (op ? { ...op, processados, total } : op)));
      setOperacaoLote((op) => (op ? { ...op, estado: 'concluido' } : op));
      sairDoModoSelecao();
      setTopicoLoteEscolhido(null);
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

  async function handleExcluirLote() {
    const ids = Array.from(selecionadas);
    if (!confirm(`Excluir ${ids.length} questão(ões)? Isso apaga também as alternativas e o histórico delas.`)) return;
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

  async function handleGerarGabaritosLote() {
    const alvos = questoes.filter((q) => selecionadas.has(q.id) && !q.gabarito_comentado);
    if (alvos.length === 0) {
      alert('Nenhuma questão selecionada está sem gabarito comentado.');
      return;
    }
    setGerandoGabaritosLote(true);
    const resultados: { questaoId: string; enunciado: string; sugestao: string; salvo: boolean; erro?: string }[] = [];
    for (let i = 0; i < alvos.length; i++) {
      const q = alvos[i];
      try {
        const resp = await fetch('/api/estudo/gerar-gabarito-comentado', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ questaoId: q.id }) });
        const resultado = await resp.json();
        if (resultado.ok) resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: resultado.comentario, salvo: false });
        else resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: '', salvo: false, erro: resultado.motivo || 'Falhou' });
      } catch {
        resultados.push({ questaoId: q.id, enunciado: q.enunciado, sugestao: '', salvo: false, erro: 'Falha de conexão' });
      }
    }
    setGerandoGabaritosLote(false);
    setRevisaoGabaritos(resultados);
    sairDoModoSelecao();
  }

  async function salvarSugestaoRevisao(questaoId: string) {
    const item = revisaoGabaritos?.find((r) => r.questaoId === questaoId);
    if (!item || !item.sugestao.trim()) return;
    try {
      await updateQuestao(questaoId, { gabarito_comentado: item.sugestao.trim() });
      setRevisaoGabaritos((prev) => (prev ? prev.map((r) => (r.questaoId === questaoId ? { ...r, salvo: true } : r)) : prev));
    } catch {
      alert('Não deu pra salvar essa questão agora.');
    }
  }

  async function handleIniciarComSelecionadas(tipo: 'treino_avulso' | 'simulado_completo') {
    const ids = Array.from(selecionadas);
    if (ids.length === 0) return;
    setIniciandoComSelecionadas(true);
    try {
      const tentativa = await iniciarTentativa({
        tipo,
        cargo_id: params.cargoId,
        fase_id: params.faseId,
        filtros_aplicados: { cargo_id: params.cargoId, topico_ids: [], apenas_erros_anteriores: false, questao_ids: ids },
      });
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}/tentativas/${tentativa.id}`);
    } catch (err) {
      console.error('Erro ao iniciar com selecionadas:', err);
      alert('Não deu pra começar agora. Tenta de novo em instantes.');
    } finally {
      setIniciandoComSelecionadas(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!fase) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Fase não encontrada</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}/cargos/${params.cargoId}`)}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-24 space-y-6">
      <div className="space-y-2">
        <TrilhaEstudo
          itens={[
            { label: concurso?.nome || 'Concurso', href: `/estudo/${params.id}` },
            { label: cargo?.nome_cargo || 'Cargo', href: `/estudo/${params.id}/cargos/${params.cargoId}` },
            { label: fase?.tipo_fase.replace(/_/g, ' ') || 'Fase', href: `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}` },
            { label: 'Banco de Questões' },
          ]}
        />
        <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}`} className="text-primary text-sm font-bold flex items-center gap-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> Voltar à fase
        </Link>
      </div>

      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div>
          <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-primary mb-1">Banco de Questões</h1>
          <p className="text-on-surface-variant flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary text-lg">assignment</span>
            {fase.tipo_fase.replace(/_/g, ' ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/novo`}>
            <button className="px-5 py-2.5 rounded-full border border-outline-variant text-primary text-sm font-bold hover:bg-primary-container/20 transition-colors active:scale-95 flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">add</span> Nova Questão
            </button>
          </Link>
          <button onClick={handleCompartilharProvaInteira} disabled={compartilhandoProva} className={`px-5 py-2.5 rounded-full border text-sm font-bold transition-colors active:scale-95 flex items-center gap-2 disabled:opacity-60 ${todasCompartilhadas ? 'border-secondary bg-secondary-container/30 text-secondary' : 'border-outline-variant text-secondary hover:bg-secondary-container/20'}`}>
            <span className="material-symbols-outlined text-lg">{todasCompartilhadas ? 'group_off' : 'group'}</span> {compartilhandoProva ? 'Aplicando...' : todasCompartilhadas ? 'Parar de Compartilhar Prova' : 'Compartilhar Prova Inteira'}
          </button>
          <button
            type="button"
            onClick={() => (modoSelecao ? sairDoModoSelecao() : setModoSelecao(true))}
            className={`px-5 py-2.5 rounded-full border text-sm font-bold transition-colors active:scale-95 flex items-center gap-2 ${modoSelecao ? 'bg-primary-container border-primary-container text-on-primary-container' : 'border-outline-variant text-on-surface-variant hover:bg-surface-container-low'}`}
          >
            <span className="material-symbols-outlined text-lg">{modoSelecao ? 'close' : 'checklist'}</span> {modoSelecao ? 'Cancelar' : 'Selecionar'}
          </button>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/gabarito-real`}>
            <button className="px-5 py-2.5 rounded-full bg-secondary-container text-on-secondary-container text-sm font-bold hover:opacity-90 transition-colors active:scale-95 flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">view_list</span> Meu Cartão-Resposta
            </button>
          </Link>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/importar`}>
            <button className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold shadow-md shadow-primary/20 hover:opacity-90 transition-all active:scale-95 flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">cloud_upload</span> Importar Questões
            </button>
          </Link>
        </div>
      </header>

      {compartilhandoProva && <BarraProgressoLote titulo="Compartilhando a prova inteira" processados={progressoCompartilhar.processados} total={progressoCompartilhar.total} unidade="questões" estado="processando" />}
      {operacaoLote && <BarraProgressoLote titulo={operacaoLote.titulo} processados={operacaoLote.processados} total={operacaoLote.total} unidade="questões" estado={operacaoLote.estado} />}

      {modoSelecao && selecionadas.size > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl p-3 shadow-md border border-outline-variant flex items-center gap-2 flex-wrap sticky top-2 z-30">
          <span className="font-bold text-sm whitespace-nowrap px-2">{selecionadas.size} selecionada(s)</span>
          <div className="h-6 w-px bg-outline-variant/30" />
          <button type="button" onClick={() => handleIniciarComSelecionadas('treino_avulso')} disabled={iniciandoComSelecionadas} className="px-3 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold whitespace-nowrap disabled:opacity-60">
            ⚡ Iniciar Treino
          </button>
          <button type="button" onClick={() => handleIniciarComSelecionadas('simulado_completo')} disabled={iniciandoComSelecionadas} className="px-3 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold whitespace-nowrap disabled:opacity-60">
            📋 Iniciar Simulado
          </button>
          <div className="h-6 w-px bg-outline-variant/30" />
          <button type="button" onClick={() => setModalEditarTipoAberto(true)} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold whitespace-nowrap">
            ✏️ Editar Tipo
          </button>
          <button type="button" onClick={() => setModalTopicoAberto(true)} className="px-3 py-1.5 rounded-full bg-primary-container/60 text-on-primary-container text-xs font-bold whitespace-nowrap">
            🔗 Vincular a um Tópico
          </button>
          <button type="button" onClick={handleGerarGabaritosLote} disabled={gerandoGabaritosLote} className="px-3 py-1.5 rounded-full bg-tertiary-container text-on-tertiary-container text-xs font-bold whitespace-nowrap disabled:opacity-60">
            ✨ {gerandoGabaritosLote ? 'Gerando...' : 'Gerar Gabaritos com IA'}
          </button>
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
          <button type="button" onClick={handleExcluirLote} className="px-3 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold whitespace-nowrap ml-auto">
            🗑️ Excluir
          </button>
        </div>
      )}

      {questoes.length > 0 && (
        <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-surface-variant flex items-center gap-4 sticky top-2 z-30">
          <div className="flex-1 relative">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant">search</span>
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar no enunciado..."
              className="w-full bg-surface-container-low border-none rounded-xl pl-12 pr-4 py-3 focus:ring-2 focus:ring-primary-container outline-none transition-shadow"
            />
          </div>
          <button
            type="button"
            onClick={() => setSomenteAtivas((v) => !v)}
            className={`p-3 rounded-xl transition-colors flex items-center justify-center shrink-0 ${somenteAtivas ? 'bg-primary text-on-primary' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-variant'}`}
            title="Só questões ativas e vigentes"
          >
            <span className="material-symbols-outlined">filter_list</span>
          </button>
        </div>
      )}

      {questoes.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
          <span className="material-symbols-outlined text-3xl text-outline">quiz</span>
          <p className="text-on-surface-variant text-sm">Nenhuma questão cadastrada ainda.</p>
        </div>
      ) : questoesFiltradas.length === 0 ? (
        <p className="text-on-surface-variant text-sm text-center py-6">Nenhuma questão bate com esse filtro.</p>
      ) : (
        <section className="flex flex-col gap-4">
          {questoesFiltradas.map((q) => {
            const tipoInfo = TIPO_INFO[q.tipo];
            const anulada = q.situacao === 'anulada';
            return (
              <article
                key={q.id}
                className={`group bg-surface-container-lowest rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow border border-surface-container flex flex-col md:flex-row gap-4 md:items-center relative overflow-hidden ${anulada ? 'opacity-80' : ''}`}
              >
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 rounded-l-2xl ${anulada ? 'bg-error' : 'bg-secondary'}`} />
                {modoSelecao && (
                  <label className="flex items-center pl-1 shrink-0 cursor-pointer">
                    <input type="checkbox" checked={selecionadas.has(q.id)} onChange={() => toggleSelecao(q.id)} className="w-5 h-5 rounded text-primary" />
                  </label>
                )}
                <Link
                  href={modoSelecao ? '#' : `/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/${q.id}/editar`}
                  onClick={(e) => {
                    if (modoSelecao) {
                      e.preventDefault();
                      toggleSelecao(q.id);
                    }
                  }}
                  className="pl-2 flex-1 flex flex-col gap-2 min-w-0"
                >
                  <div className="flex items-center gap-3 flex-wrap">
                    {q.numero_na_prova != null && (
                      <span className={`bg-surface-container text-on-surface text-label-sm px-2.5 py-1 rounded-md ${anulada ? 'line-through decoration-outline' : ''}`}>
                        Questão {String(q.numero_na_prova).padStart(2, '0')}
                      </span>
                    )}
                    <span className={`${tipoInfo.bg} ${tipoInfo.texto} text-label-sm px-2.5 py-1 rounded-md border ${tipoInfo.borda}`}>{tipoInfo.label}</span>
                    {anulada ? (
                      <span className="bg-error-container text-on-error-container text-label-sm px-2.5 py-1 rounded-full flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">cancel</span> Anulada
                      </span>
                    ) : (
                      <span className="bg-secondary-container text-on-secondary-container text-label-sm px-2.5 py-1 rounded-full flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">check_circle</span> Vigente
                      </span>
                    )}
                  </div>
                  <p className={`line-clamp-2 leading-relaxed ${anulada ? 'italic text-on-surface-variant' : ''}`}>{q.enunciado}</p>
                </Link>

                <div className="flex items-center gap-4 md:gap-6 justify-between md:justify-end border-t md:border-t-0 md:border-l border-surface-variant pt-4 md:pt-0 md:pl-6 shrink-0">
                  {(() => {
                    const gabaritoLetra = alternativasPorQuestao[q.id]?.find((a) => a.correta)?.letra || null;
                    if (!gabaritoLetra) return null;
                    const visivel = gabaritosVisiveis.has(q.id);
                    return (
                      <button
                        type="button"
                        onClick={() => toggleGabarito(q.id)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-low hover:bg-surface-container transition-colors"
                        title={visivel ? 'Ocultar gabarito' : 'Ver gabarito'}
                      >
                        <span className="material-symbols-outlined text-base text-on-surface-variant">{visivel ? 'visibility_off' : 'visibility'}</span>
                        <span className={`text-label-sm font-bold ${visivel ? 'text-secondary' : 'text-on-surface-variant'}`}>
                          {visivel ? gabaritoLetra : '••'}
                        </span>
                      </button>
                    );
                  })()}

                  <div className="flex items-center gap-2">
                    <span className={`text-label-sm ${q.ativo ? 'text-on-surface-variant' : 'text-outline'}`}>{q.ativo ? 'Ativa' : 'Inativa'}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleAtiva(q)}
                      disabled={processando === q.id}
                      className={`relative w-10 h-5 rounded-full transition-colors ${q.ativo ? 'bg-primary-container' : 'bg-surface-variant'}`}
                      aria-label={q.ativo ? 'Desativar questão' : 'Ativar questão'}
                    >
                      <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${q.ativo ? 'right-0.5' : 'left-0.5'}`} />
                    </button>
                  </div>

                  <div className="relative flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                    <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/fases/${params.faseId}/questoes/${q.id}/editar`} className="p-2 text-on-surface-variant hover:text-primary hover:bg-primary-container/20 rounded-full transition-colors" title="Editar">
                      <span className="material-symbols-outlined text-lg">edit</span>
                    </Link>
                    <button type="button" disabled={processando === q.id} onClick={() => handleDuplicar(q)} className="p-2 text-on-surface-variant hover:text-secondary hover:bg-secondary-container/30 rounded-full transition-colors" title="Duplicar">
                      <span className="material-symbols-outlined text-lg">content_copy</span>
                    </button>
                    <button type="button" disabled={processando === q.id} onClick={() => handleExcluir(q)} className="p-2 text-on-surface-variant hover:text-error hover:bg-error-container/50 rounded-full transition-colors" title="Excluir">
                      <span className="material-symbols-outlined text-lg">delete</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {questoes.length > 0 && (
        <button
          type="button"
          onClick={handleIniciarSimulado}
          disabled={iniciandoSimulado}
          className="fixed bottom-24 md:bottom-8 right-6 md:right-8 z-40 bg-primary hover:opacity-90 text-on-primary font-bold text-sm rounded-full px-5 py-3 shadow-lg shadow-primary/30 flex items-center gap-2 transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
        >
          <span className="material-symbols-outlined text-lg">play_circle</span>
          {iniciandoSimulado ? 'Iniciando...' : 'Iniciar Simulado'}
        </button>
      )}

      {/* Modal editar tipo em lote */}
      {modalEditarTipoAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setModalEditarTipoAberto(false)}>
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
              <p className="text-xs text-on-surface-variant mt-2">Isso só troca a classificação do tipo — não altera as alternativas já cadastradas.</p>
            </div>
            <div className="flex gap-3">
              <button type="button" onClick={() => setModalEditarTipoAberto(false)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">Cancelar</button>
              <button type="button" onClick={handleEditarTipoLote} disabled={!tipoLoteEscolhido} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-50">Aplicar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal vincular tópico em lote */}
      {modalTopicoAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setModalTopicoAberto(false)}>
          <div className="bg-surface-container-lowest w-full max-w-lg rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-headline font-bold text-lg">Vincular {selecionadas.size} questão(ões) a um tópico</h3>
            {arvoreConteudo.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Esse cargo ainda não tem conteúdo programático cadastrado.</p>
            ) : (
              <TopicoPicker arvore={arvoreConteudo} selecionados={topicoLoteEscolhido ? [topicoLoteEscolhido] : []} onChange={(ids) => setTopicoLoteEscolhido(ids[ids.length - 1] || null)} />
            )}
            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => setModalTopicoAberto(false)} className="flex-1 bg-surface-container text-on-surface font-bold py-3 rounded-full">Cancelar</button>
              <button type="button" onClick={handleVincularTopicoLote} disabled={!topicoLoteEscolhido} className="flex-1 bg-primary text-on-primary font-bold py-3 rounded-full disabled:opacity-50">Vincular</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de revisão de gabaritos gerados em lote */}
      {revisaoGabaritos && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => setRevisaoGabaritos(null)}>
          <div className="bg-surface-container-lowest w-full max-w-2xl rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-lg">Revisar gabaritos gerados ({revisaoGabaritos.length})</h3>
              <button type="button" onClick={() => setRevisaoGabaritos(null)} className="p-1 text-on-surface-variant"><span className="material-symbols-outlined">close</span></button>
            </div>
            <p className="text-sm text-on-surface-variant">Revise e edite cada sugestão antes de salvar — nada foi gravado ainda.</p>
            <div className="space-y-3">
              {revisaoGabaritos.map((r) => (
                <div key={r.questaoId} className={`p-3 rounded-xl border ${r.salvo ? 'border-secondary bg-secondary-container/20' : r.erro ? 'border-error/40 bg-error-container/10' : 'border-outline-variant/30'}`}>
                  <p className="text-xs text-on-surface-variant line-clamp-2 mb-2">{r.enunciado}</p>
                  {r.erro ? (
                    <p className="text-error text-xs">{r.erro}</p>
                  ) : (
                    <>
                      <textarea
                        value={r.sugestao}
                        onChange={(e) => setRevisaoGabaritos((prev) => prev!.map((x) => (x.questaoId === r.questaoId ? { ...x, sugestao: e.target.value } : x)))}
                        disabled={r.salvo}
                        rows={3}
                        className="w-full bg-surface-container-low border border-outline-variant/30 rounded-lg p-2 text-sm resize-y disabled:opacity-70"
                      />
                      {!r.salvo && (
                        <button type="button" onClick={() => salvarSugestaoRevisao(r.questaoId)} className="mt-2 text-xs font-bold text-primary bg-primary-container/40 px-3 py-1.5 rounded-full">
                          Salvar essa
                        </button>
                      )}
                      {r.salvo && <p className="text-xs text-secondary font-bold mt-1">✓ Salvo</p>}
                    </>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setRevisaoGabaritos(null)} className="w-full bg-surface-container text-on-surface font-bold py-3 rounded-full">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
}
