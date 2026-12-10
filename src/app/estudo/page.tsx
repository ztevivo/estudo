'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { Button } from '@/components/ui';
import { getConcursos, deleteConcurso, duplicateConcurso, getResumoDashboardEstudo, contarQuestoesDoConcurso, contarQuestoesBancoGeral, getTentativasGerais, getEstatisticasTentativas, getCargoById, getAtalhosCargos, type AtalhoCargo } from '@/lib/supabase/estudo';
import type { Concurso, StatusInteresseConcurso, ResumoDashboardEstudo, Tentativa } from '@/types/estudo';

const STATUS_LABEL: Record<StatusInteresseConcurso, string> = {
  avaliando: 'Avaliando',
  vou_fazer: 'Vou fazer',
  nao_vou_fazer: 'Não vou fazer',
  passado: 'Concurso passado',
};

// Cor por SIGNIFICADO (status), não por posição na lista — cada status
// sempre usa a mesma cor em qualquer lugar do dashboard.
const STATUS_BARRA: Record<StatusInteresseConcurso, string> = {
  vou_fazer: 'bg-amber-400',
  avaliando: 'bg-peach-300',
  nao_vou_fazer: 'bg-surface-container-highest',
  passado: 'bg-surface-container-highest',
};

const STATUS_PILL: Record<StatusInteresseConcurso, string> = {
  vou_fazer: 'bg-amber-100 text-amber-800 border-amber-200',
  avaliando: 'bg-peach-100 text-text-peach-dark border-peach-200',
  nao_vou_fazer: 'bg-surface-container-high text-on-surface-variant border-outline-variant',
  passado: 'bg-surface-container-high text-on-surface-variant border-outline-variant',
};

const FRASES_MOTIVACIONAIS = [
  'Um passo de cada vez — você está indo muito bem nos estudos hoje!',
  'Cada questão resolvida é um tijolo a mais na sua aprovação.',
  'Constância vale mais que intensidade. Continue assim!',
];

const TIPO_TENTATIVA_LABEL: Record<string, string> = {
  treino_avulso: 'Treino avulso',
  simulado_completo: 'Simulado',
  duelo: 'Duelo',
};

const FILTRO_CONCURSO_STATUS: Record<'todos' | 'em_andamento' | 'concluidos', StatusInteresseConcurso[] | null> = {
  todos: null,
  em_andamento: ['vou_fazer', 'avaliando'],
  concluidos: ['passado'],
};

export default function DashboardEstudoPage() {
  const [concursos, setConcursos] = useState<Concurso[] | null>(null);
  const [resumo, setResumo] = useState<ResumoDashboardEstudo | null>(null);
  const [menuAbertoId, setMenuAbertoId] = useState<string | null>(null);
  const [processando, setProcessando] = useState<string | null>(null);
  const [totalQuestoesBanco, setTotalQuestoesBanco] = useState(0);
  const [percentualAcertoGeral, setPercentualAcertoGeral] = useState<number | null>(null);
  const [ultimasTentativas, setUltimasTentativas] = useState<
    { tentativa: Tentativa; corretas: number; respondidas: number; cargoNome: string | null }[]
  >([]);
  const [filtroStatus, setFiltroStatus] = useState<'todos' | 'em_andamento' | 'concluidos'>('todos');
  const [atalhos, setAtalhos] = useState<AtalhoCargo[]>([]);

  const carregar = useCallback(async () => {
    const cs = await getConcursos();
    setConcursos(cs);
    // Atalhos de todos os cargos (para "Continuar estudando" e para o link direto ao cargo)
    getAtalhosCargos(cs.map((c) => c.id)).then(setAtalhos);
    setResumo(await getResumoDashboardEstudo());

    const [totalQuestoes, tentativas] = await Promise.all([contarQuestoesBancoGeral(), getTentativasGerais()]);
    setTotalQuestoesBanco(totalQuestoes);

    const finalizadas = tentativas.filter((t) => t.finalizado_em);
    const estatisticasGerais = await getEstatisticasTentativas(finalizadas.map((t) => t.id));
    const totalRespondidas = Object.values(estatisticasGerais).reduce((s, e) => s + e.respondidas, 0);
    const totalCorretas = Object.values(estatisticasGerais).reduce((s, e) => s + e.corretas, 0);
    setPercentualAcertoGeral(totalRespondidas > 0 ? Math.round((totalCorretas / totalRespondidas) * 100) : null);

    const recentes = finalizadas.slice(0, 3);
    const cargoIdsUnicos = Array.from(new Set(recentes.map((t) => t.cargo_id).filter((id): id is string => !!id)));
    const cargos = await Promise.all(cargoIdsUnicos.map((id) => getCargoById(id)));
    const nomeCargoPorId = new Map(cargos.filter((c): c is NonNullable<typeof c> => !!c).map((c) => [c.id, c.nome_cargo]));
    setUltimasTentativas(
      recentes.map((t) => ({
        tentativa: t,
        corretas: estatisticasGerais[t.id]?.corretas || 0,
        respondidas: estatisticasGerais[t.id]?.respondidas || 0,
        cargoNome: t.cargo_id ? nomeCargoPorId.get(t.cargo_id) || null : null,
      }))
    );
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (!menuAbertoId) return;
    const fechar = () => setMenuAbertoId(null);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuAbertoId]);

  async function handleDuplicar(c: Concurso) {
    setMenuAbertoId(null);
    setProcessando(c.id);
    try {
      await duplicateConcurso(c);
      await carregar();
    } catch (err) {
      console.error('Erro ao duplicar concurso:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleExcluir(c: Concurso) {
    setMenuAbertoId(null);
    const totalQuestoes = await contarQuestoesDoConcurso(c.id);
    const avisoQuestoes =
      totalQuestoes > 0
        ? ` ${totalQuestoes} questão(ões) cadastrada(s) nas provas dele NÃO serão apagadas — ficam soltas, sem vínculo, disponíveis no Banco de Questões.`
        : '';
    if (!confirm(`Excluir "${c.nome}"? Isso apaga também todos os cargos, fases e anexos cadastrados nele — não tem como desfazer.${avisoQuestoes}`)) return;
    setProcessando(c.id);
    try {
      await deleteConcurso(c.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir concurso:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  // Concurso com um cargo só: o link vai direto para o cargo (menos um clique)
  const linkDoConcurso = (concursoId: string) => {
    const cs = atalhos.filter((a) => a.concursoId === concursoId);
    return cs.length === 1 ? `/estudo/${concursoId}/cargos/${cs[0].cargoId}` : `/estudo/${concursoId}`;
  };
  const concursoPorId = new Map((concursos || []).map((c) => [c.id, c]));
  const ativos = atalhos
    .filter((a) => {
      const st = concursoPorId.get(a.concursoId)?.status_interesse;
      return st === 'vou_fazer' || st === 'avaliando';
    })
    .sort((a, b) => {
      const sa = concursoPorId.get(a.concursoId)?.status_interesse === 'vou_fazer' ? 0 : 1;
      const sb = concursoPorId.get(b.concursoId)?.status_interesse === 'vou_fazer' ? 0 : 1;
      return sa - sb || (a.proximaData || '9999').localeCompare(b.proximaData || '9999');
    });

  const carregando = concursos === null || resumo === null;
  const vazio = !carregando && concursos.length === 0;
  const frase = FRASES_MOTIVACIONAIS[new Date().getDate() % FRASES_MOTIVACIONAIS.length];
  const focoConcurso = resumo?.proximaProva ? concursos?.find((c) => c.id === resumo.proximaProva!.concursoId) : null;
  const diasRestantes = resumo?.proximaProva
    ? Math.max(0, Math.round((new Date(`${resumo.proximaProva.dataFase}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000))
    : null;

  return (
    <div className="pt-6 pb-8 space-y-8">
      <header className="flex justify-between items-end gap-4 flex-wrap">
        <div>
          <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-text-amber-dark">Estudo</h1>
          <p className="text-amber-700 text-sm mt-1">Seu painel de aprovação</p>
        </div>
        <div className="flex items-center gap-2">
        <Link href="/estudo/catalogo" className="text-sm font-bold text-amber-800 px-4 py-2.5 rounded-full hover:bg-amber-100 flex items-center gap-1.5">
          <span className="material-symbols-outlined text-lg">library_books</span> Catálogo
        </Link>
        <Link href="/estudo/novo">
          <button className="bg-amber-200 hover:bg-amber-300 text-amber-900 font-bold text-sm px-5 py-2.5 rounded-full shadow-[0_4px_14px_rgba(251,191,36,0.25)] transition-transform hover:-translate-y-0.5 active:translate-y-0 flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">add</span> Novo Concurso
          </button>
        </Link>
        </div>
      </header>

      {carregando ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="md:col-span-2 rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 220 }} />
          <div className="rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 220 }} />
        </div>
      ) : vazio ? (
        <div className="text-center py-10">
          <IconeEstudo icone="school" tamanho={64} className="w-28 h-28 mx-auto" />
          <h3 className="font-headline font-bold text-xl text-text-amber-dark mt-2">Nenhum concurso ainda</h3>
          <p className="text-amber-700 text-sm mb-5 max-w-md mx-auto">
            Encontre seu concurso pronto no catálogo — etapas, conteúdo e regras já cadastrados. Depois é só gerar seu plano de estudos. 🌱
          </p>
          <Link href="/estudo/catalogo">
            <Button icon="library_books">Ver catálogo de concursos</Button>
          </Link>
          <p className="text-xs text-amber-700 mt-4">
            Não achou o seu? <Link href="/estudo/novo" className="font-bold underline">Cadastre à mão</Link>.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Hero — Foco do Momento */}
            <div className="md:col-span-2 bg-surface-container-lowest rounded-3xl p-6 shadow-[0_8px_30px_rgba(251,191,36,0.12)] border border-amber-100 flex flex-col sm:flex-row gap-6 relative overflow-hidden">
              <div className="absolute -right-10 -top-10 w-40 h-40 bg-amber-200 rounded-full blur-3xl opacity-50" />
              <div className="absolute -left-10 -bottom-10 w-32 h-32 bg-peach-200 rounded-full blur-3xl opacity-50" />

              <div className="flex-1 z-10 flex flex-col justify-between min-w-0">
                <div>
                  <div className="inline-flex items-center gap-2 bg-amber-100 text-amber-800 text-label-sm font-bold px-3 py-1 rounded-full mb-3">
                    <span className="material-symbols-outlined text-sm">local_fire_department</span> Foco do Momento
                  </div>
                  {resumo.proximaProva ? (
                    <>
                      <h2 className="font-headline font-bold text-xl text-text-amber-dark truncate">{resumo.proximaProva.concursoNome}</h2>
                      <p className="text-amber-700 text-sm mt-0.5">
                        {resumo.proximaProva.cargoNome}
                        {focoConcurso?.banca ? ` · ${focoConcurso.banca}` : ''}
                      </p>
                    </>
                  ) : (
                    <p className="text-amber-700 text-sm">Nenhuma prova com data marcada ainda — cadastre as fases dos seus cargos pra acompanhar a contagem regressiva aqui.</p>
                  )}
                </div>
                {resumo.proximaProva && (
                  <div className="mt-6 flex gap-3">
                    <div className="bg-surface-amber px-4 py-3 rounded-2xl border border-amber-200 text-center">
                      <span className="block font-headline font-extrabold text-2xl text-amber-600">{diasRestantes}</span>
                      <span className="block text-label-sm font-bold text-amber-800">Dias p/ prova</span>
                    </div>
                    <Link
                      href={linkDoConcurso(resumo.proximaProva.concursoId)}
                      className="bg-surface-peach px-4 py-3 rounded-2xl border border-peach-200 flex flex-col justify-center items-center text-center hover:bg-peach-100 transition-colors"
                    >
                      <span className="material-symbols-outlined text-peach-400 mb-0.5">edit_calendar</span>
                      <span className="block text-label-sm font-bold text-text-peach-dark">Ver concurso</span>
                    </Link>
                  </div>
                )}
              </div>

              <div className="w-full sm:w-40 flex justify-center items-center z-10 shrink-0">
                <IconeEstudo icone="school" tamanho={60} className="w-28 h-28" />
              </div>
            </div>

            {/* Stats em grade 2x2 */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_30px_rgba(251,191,36,0.08)] border border-amber-100 flex flex-col gap-2">
                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">assignment</span>
                </div>
                <div>
                  <p className="text-amber-700 text-xs">Total Monitorados</p>
                  <p className="font-headline font-bold text-lg text-text-amber-dark">{resumo.totalConcursos} <span className="text-xs font-normal">concursos</span></p>
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_30px_rgba(251,191,36,0.08)] border border-peach-100 flex flex-col gap-2">
                <div className="w-10 h-10 rounded-full bg-peach-100 text-peach-500 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">event_upcoming</span>
                </div>
                <div>
                  <p className="text-amber-700 text-xs">Provas Próximas</p>
                  <p className="font-headline font-bold text-lg text-text-amber-dark">{resumo.provasProximas30Dias} <span className="text-xs font-normal">em 30 dias</span></p>
                </div>
              </div>
              <div className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_30px_rgba(251,191,36,0.08)] border border-gold-200 flex flex-col gap-2">
                <div className="w-10 h-10 rounded-full bg-gold-100 text-gold-500 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">campaign</span>
                </div>
                <div>
                  <p className="text-amber-700 text-xs">Inscrições Abertas</p>
                  <p className="font-headline font-bold text-lg text-text-amber-dark">{resumo.inscricoesAbertas} <span className="text-xs font-normal">oportunidades</span></p>
                </div>
              </div>
              <Link href="/estudo/questoes" className="bg-surface-container-lowest rounded-3xl p-4 shadow-[0_8px_30px_rgba(251,191,36,0.08)] border border-secondary-container flex flex-col gap-2 hover:border-secondary transition-colors">
                <div className="w-10 h-10 rounded-full bg-secondary-container text-secondary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-lg">quiz</span>
                </div>
                <div>
                  <p className="text-amber-700 text-xs">Banco de Questões</p>
                  <p className="font-headline font-bold text-lg text-text-amber-dark">{totalQuestoesBanco} <span className="text-xs font-normal">questões</span></p>
                  {percentualAcertoGeral !== null && <p className="text-xs text-secondary font-bold mt-0.5">{percentualAcertoGeral}% de acertos</p>}
                </div>
              </Link>
            </div>
          </div>

          {/* Continuar estudando (dez06): atalhos diretos de cada cargo, sem passar por concurso › cargo › etapa */}
          {ativos.length > 0 && (
            <section>
              <div className="flex justify-between items-end mb-3 gap-3">
                <div>
                  <h3 className="font-headline font-bold text-lg text-text-amber-dark">Continuar estudando</h3>
                  <p className="text-amber-700 text-xs mt-0.5">{frase}</p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ativos.map((a) => {
                  const c = concursoPorId.get(a.concursoId);
                  const base = `/estudo/${a.concursoId}/cargos/${a.cargoId}`;
                  return (
                    <div key={a.cargoId} className="bg-surface-container-lowest rounded-2xl p-4 border border-amber-100 shadow-sm flex flex-col gap-3">
                      <Link href={base} className="flex items-center gap-3 min-w-0 group">
                        {c?.imagem_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.imagem_url} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0 border border-outline-variant/20" />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                            <span className="material-symbols-outlined">school</span>
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="font-headline font-bold text-sm text-text-amber-dark truncate group-hover:underline">{a.nomeCargo}</p>
                          <p className="text-xs text-amber-700 truncate">
                            {[c?.nome, c?.banca].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <span className="material-symbols-outlined text-amber-500">chevron_right</span>
                      </Link>
                      <p className="text-xs text-on-surface-variant flex flex-wrap gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">quiz</span>{a.totalQuestoes} questões de prova</span>
                        {a.proximaData && (
                          <span className="inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">event</span>próxima data {new Date(`${a.proximaData}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })}</span>
                        )}
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {a.faseProvaId ? (
                          <Link href={`${base}/fases/${a.faseProvaId}/questoes`} title={a.faseProvaNome || undefined} className="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-90">
                            <span className="material-symbols-outlined text-lg">edit_note</span>Resolver prova
                          </Link>
                        ) : (
                          <Link href={`/estudo/importar-prova?concurso=${a.concursoId}&cargo=${a.cargoId}`} className="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high">
                            <span className="material-symbols-outlined text-lg">upload_file</span>Importar prova
                          </Link>
                        )}
                        <Link href={`${base}/treino`} className="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-bold hover:opacity-90">
                          <span className="material-symbols-outlined text-lg">fitness_center</span>Treinar
                        </Link>
                        <Link href={`${base}/conteudo`} className="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high">
                          <span className="material-symbols-outlined text-lg">menu_book</span>Conteúdo
                        </Link>
                        <Link href={`${base}/desempenho`} className="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-surface-container text-on-surface-variant text-xs font-bold hover:bg-surface-container-high">
                          <span className="material-symbols-outlined text-lg">analytics</span>Desempenho
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Últimos Cadernos Praticados */}
          {ultimasTentativas.length > 0 && (
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-headline font-bold text-lg text-text-amber-dark">Últimos Cadernos Praticados</h3>
                <Link href="/estudo/desempenho" className="text-sm font-bold text-primary hover:underline">Ver Desempenho →</Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {ultimasTentativas.map(({ tentativa, corretas, respondidas, cargoNome }) => {
                  const percentual = respondidas > 0 ? Math.round((corretas / respondidas) * 100) : null;
                  // Tentativas avulsas usam a tela simplificada; as do cargo, a rota do cargo.
                  // dez06: o concurso do cargo vem dos atalhos, então dá para linkar as do cargo também
                  const concursoDoCargo = tentativa.cargo_id ? atalhos.find((x) => x.cargoId === tentativa.cargo_id)?.concursoId : null;
                  const href = !tentativa.cargo_id
                    ? `/estudo/tentativas/${tentativa.id}`
                    : concursoDoCargo
                      ? `/estudo/${concursoDoCargo}/cargos/${tentativa.cargo_id}/tentativas/${tentativa.id}`
                      : null;
                  const Wrapper = href ? Link : 'div';
                  const wrapperProps = href ? { href } : {};
                  return (
                    <Wrapper key={tentativa.id} {...(wrapperProps as any)} className="bg-surface-container-lowest rounded-2xl border border-amber-50 p-5 shadow-sm hover:shadow-md hover:border-amber-200 transition-all flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-bold">{TIPO_TENTATIVA_LABEL[tentativa.tipo] || tentativa.tipo}</span>
                          <span className="text-xs text-amber-700 font-semibold">{new Date(tentativa.iniciado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
                        </div>
                        <p className="text-sm text-amber-700">{cargoNome || 'Avulso'} · {respondidas} questão(ões)</p>
                      </div>
                      {percentual !== null && (
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs font-bold">
                            <span className="text-on-surface">Aproveitamento</span>
                            <span className="text-primary">{percentual}% ({corretas}/{respondidas})</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                            <div className="h-full rounded-full bg-primary" style={{ width: `${percentual}%` }} />
                          </div>
                        </div>
                      )}
                    </Wrapper>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lista de concursos */}
          <div>
            <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
              <h3 className="font-headline font-bold text-lg text-text-amber-dark">Meus Concursos</h3>
              <div className="flex items-center gap-1.5 p-1 rounded-full bg-amber-100/60 border border-amber-200">
                {(['todos', 'em_andamento', 'concluidos'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFiltroStatus(f)}
                    className={`px-3.5 py-1 rounded-full text-xs font-bold transition-all ${filtroStatus === f ? 'bg-surface-container-lowest text-amber-800 shadow-sm' : 'text-amber-700'}`}
                  >
                    {f === 'todos' ? 'Todos' : f === 'em_andamento' ? 'Em Andamento' : 'Concluídos'}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3">
              {concursos
                .filter((c) => {
                  const permitidos = FILTRO_CONCURSO_STATUS[filtroStatus];
                  return !permitidos || permitidos.includes(c.status_interesse);
                })
                .map((c) => (
                <div key={c.id} className="relative">
                  <Link
                    href={linkDoConcurso(c.id)}
                    className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-amber-50 hover:shadow-md hover:border-amber-200 transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={`w-2 h-12 rounded-full shrink-0 ${STATUS_BARRA[c.status_interesse]}`} />
                      {c.imagem_url && (
                        <img src={c.imagem_url} alt={c.nome} className="w-12 h-12 rounded-xl object-cover shrink-0 border border-outline-variant/20" />
                      )}
                      <div className="min-w-0">
                        <h4 className="font-headline font-bold text-base text-text-amber-dark truncate">{c.nome}</h4>
                        <p className="text-amber-700 text-sm truncate">{[c.orgao, c.banca].filter(Boolean).join(' · ') || 'Sem órgão/banca cadastrado'}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between md:justify-end gap-4 md:gap-6 pl-6 md:pl-0 pr-12">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${STATUS_PILL[c.status_interesse]}`} style={{ letterSpacing: '0.04em' }}>
                        {STATUS_LABEL[c.status_interesse].toUpperCase()}
                      </span>
                    </div>
                  </Link>

                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); setMenuAbertoId(menuAbertoId === c.id ? null : c.id); }}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-amber-600 p-1.5 rounded-full hover:bg-amber-50"
                    aria-label="Mais opções"
                  >
                    <span className="material-symbols-outlined text-xl">more_horiz</span>
                  </button>

                  {menuAbertoId === c.id && (
                    <div className="absolute right-4 top-14 z-20 rounded-xl bg-surface-container-lowest shadow-xl overflow-hidden" style={{ minWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                      <Link href={`/estudo/${c.id}/editar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-amber-50 flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">edit</span> Editar
                      </Link>
                      <Link href={`/estudo/importar-prova?concurso=${c.id}`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-amber-50 flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">upload_file</span> Importar prova
                      </Link>
                      <button type="button" disabled={processando === c.id} onClick={() => handleDuplicar(c)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-amber-50 flex items-center gap-2">
                        <span className="material-symbols-outlined text-base">content_copy</span> Duplicar
                      </button>
                      <button type="button" disabled={processando === c.id} onClick={() => handleExcluir(c)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-peach-50 flex items-center gap-2 text-peach-500">
                        <span className="material-symbols-outlined text-base">delete</span> Excluir
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
