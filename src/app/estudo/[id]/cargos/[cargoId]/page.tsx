'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconeEstudo } from '@/components/estudo/IconeEstudo';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import {
  getCargoById, getFases, getConcursoById, deleteFase, duplicateFase, contarQuestoesDaFase,
  deleteCargo, duplicateCargo, contarQuestoesDoCargo, getDesempenhoPorTopico, getAtalhosCargos,
  getTentativasDoCargo, getEstatisticasTentativas, updateFase, getPlanoAtivo } from '@/lib/supabase/estudo';
import type { Cargo, Concurso, Fase, SituacaoUsuarioFase, Tentativa } from '@/types/estudo';
import { ESCOLARIDADE_LABEL } from '@/types/estudo';
import type { ConteudoItemComFilhos, EstatisticaTopico } from '@/types/estudo';
import { formatDate, formatDateExtenso, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';

const FRASES_MOTIVACIONAIS = [
  'Cada disciplina revisada te deixa mais perto da posse! Constância vale mais que pressa. ✨',
  'Você não precisa ser perfeito hoje — só um pouco melhor que ontem.',
  'Respira, organiza o dia, e vai questão por questão. Você está no caminho certo.',
];

// Pedido em 17/set/2026: clicar numa fase deve abrir DIRETO
// a página do modelo especializado (Temas Cotados, TAF, Psicológica),
// sem passar pela tela intermediária de atalhos — essa continua
// existindo só como a própria página do modelo 'questoes'/'generico',
// que já mostra Resultado Final + os atalhos certos.
function linkDaFase(concursoId: string, cargoId: string, fase: Fase): string {
  const base = `/estudo/${concursoId}/cargos/${cargoId}/fases/${fase.id}`;
  if (fase.modelo_pagina === 'questoes') return `${base}/prova`;
  if (fase.modelo_pagina === 'discursiva_temas') return `${base}/temas-cotados`;
  if (fase.modelo_pagina === 'taf') return `${base}/taf`;
  if (fase.modelo_pagina === 'psicologica') return `${base}/psicologica`;
  if (fase.modelo_pagina === 'exames_medicos') return `${base}/exames-medicos`;
  if (fase.modelo_pagina === 'investigacao_social') return `${base}/investigacao-social`;
  if (fase.modelo_pagina === 'titulos') return `${base}/titulos`;
  if (fase.modelo_pagina === 'curso_formacao') return `${base}/curso-formacao`;
  if (fase.modelo_pagina === 'heteroidentificacao') return `${base}/heteroidentificacao`;
  if (fase.modelo_pagina === 'nomeacao_posse') return `${base}/nomeacao-posse`;
  if (fase.modelo_pagina === 'prova_pratica') return `${base}/prova-pratica`;
  // 28/set/2026: a página de Prazo é a padrão das etapas com data-limite.
  if (fase.modelo_pagina === 'prazo_administrativo') return `${base}/prazo`;
  if (fase.modelo_pagina === 'convocacao_resultado') return `${base}/convocacao`;
  return base;
}

function estiloNo(situacao: SituacaoUsuarioFase, ehProxima: boolean) {
  if (situacao === 'fez_a_prova') {
    return { pill: 'bg-secondary text-on-secondary', badge: 'Concluída', badgeCor: 'bg-secondary-container/60 text-on-secondary-container', borda: 'border-outline-variant/25' };
  }
  if (situacao === 'aguardando' && ehProxima) {
    return { pill: 'bg-primary text-on-primary ring-4 ring-primary-container', badge: 'Próxima prova', badgeCor: 'bg-primary text-on-primary', borda: 'border-2 border-primary-container' };
  }
  if (situacao === 'aguardando') {
    return { pill: 'bg-surface-container-lowest text-outline ring-4 ring-surface-container border border-outline-variant', badge: 'Aguardando', badgeCor: 'bg-surface-container-highest text-on-surface-variant', borda: 'border-outline-variant/25' };
  }
  return { pill: 'bg-surface-container-lowest text-outline ring-4 ring-surface-container border border-outline-variant', badge: 'Não realizada', badgeCor: 'bg-surface-container-highest text-on-surface-variant', borda: 'border-outline-variant/25' };
}

export default function DetalheCargoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [planoEstudo, setPlanoEstudo] = useState<{ metodo: string; minutos: number } | null | undefined>(undefined);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [fases, setFases] = useState<Fase[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuFaseId, setMenuFaseId] = useState<string | null>(null);
  const [menuCargoAberto, setMenuCargoAberto] = useState(false);
  // dez06: etapa de prova com questões, para o botão principal "Resolver prova"
  const [faseProva, setFaseProva] = useState<{ id: string; nome: string | null } | null>(null);
  const [processando, setProcessando] = useState<string | null>(null);

  const [arvore, setArvore] = useState<ConteudoItemComFilhos[]>([]);
  const [estatisticasPorTopico, setEstatisticasPorTopico] = useState<Record<string, EstatisticaTopico>>({});
  const [totalQuestoesCargo, setTotalQuestoesCargo] = useState(0);
  const [tentativas, setTentativas] = useState<Tentativa[]>([]);
  const [estatisticasTentativas, setEstatisticasTentativas] = useState<Record<string, { respondidas: number; corretas: number }>>({});

  const carregar = useCallback(async () => {
    const [cg, fsOriginais] = await Promise.all([getCargoById(params.cargoId), getFases(params.cargoId)]);
    getAtalhosCargos([params.id]).then((as) => {
      const a = as.find((x) => x.cargoId === params.cargoId);
      setFaseProva(a?.faseProvaId ? { id: a.faseProvaId, nome: a.faseProvaNome } : null);
    });
    setCargo(cg);
    getPlanoAtivo(params.cargoId).then((p) => setPlanoEstudo(p ? { metodo: p.plano.metodo, minutos: p.materias.reduce((a, x) => a + x.minutos_por_volta, 0) } : null));

    // Mesma correção feita no Fluxo do Concurso, aplicada aqui também
    // — pedido em 18/set/2026: sem isso, a Contagem
    // Regressiva desta tela ficava travada num marco administrativo
    // já vencido se o usuário abrisse o cargo sem antes visitar a
    // aba Fluxo do Concurso.
    const hojeISO = hojeISOLocal();
    const vencidasNaoMarcadas = fsOriginais.filter((f) => f.categoria === 'administrativa' && f.situacao_usuario === 'aguardando' && f.data_fase && f.data_fase < hojeISO);
    let fs = fsOriginais;
    if (vencidasNaoMarcadas.length > 0) {
      await Promise.all(vencidasNaoMarcadas.map((f) => updateFase(f.id, { situacao_usuario: 'fez_a_prova' })));
      fs = fsOriginais.map((f) => (vencidasNaoMarcadas.some((v) => v.id === f.id) ? { ...f, situacao_usuario: 'fez_a_prova' as const } : f));
    }
    setFases(fs);
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));

    const [desempenho, totalQuestoes, tts] = await Promise.all([
      getDesempenhoPorTopico(params.cargoId),
      contarQuestoesDoCargo(params.cargoId),
      getTentativasDoCargo(params.cargoId),
    ]);
    setArvore(desempenho.arvore);
    setEstatisticasPorTopico(desempenho.estatisticasPorTopico);
    setTotalQuestoesCargo(totalQuestoes);
    setTentativas(tts);
    setEstatisticasTentativas(await getEstatisticasTentativas(tts.filter((t) => t.finalizado_em).map((t) => t.id)));

    setLoading(false);
  }, [params.cargoId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (!menuFaseId && !menuCargoAberto) return;
    const fechar = () => {
      setMenuFaseId(null);
      setMenuCargoAberto(false);
    };
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuFaseId, menuCargoAberto]);

  // Mover a ordem direto no card, sem precisar entrar na edição —
  // pedido em 19/set/2026: quando o edital ainda não
  // define a data de uma fase (mas o usuário já sabe que ela existe),
  // ele cadastra sem data e ajusta a posição manualmente até que uma
  // retificação traga a data certa. Troca a "ordem" entre a fase e a
  // vizinha (na sequência JÁ ORDENADA de fasesProva), sem mexer em
  // mais nada.
  async function handleMoverFase(indice: number, direcao: -1 | 1) {
    const alvo = fasesProva[indice + direcao];
    const atual = fasesProva[indice];
    if (!alvo) return;
    setProcessando(atual.id);
    try {
      await Promise.all([
        updateFase(atual.id, { ordem: alvo.ordem }),
        updateFase(alvo.id, { ordem: atual.ordem }),
      ]);
      await carregar();
    } catch (err) {
      console.error('Erro ao mover ordem da fase:', err);
      alert('Não deu pra mover agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  // Dar baixa direto no card, sem precisar entrar na página da fase
  // — pedido em 17/set/2026.
  async function handleMarcarRealizadaFase(f: Fase) {
    setProcessando(f.id);
    try {
      await updateFase(f.id, { situacao_usuario: f.situacao_usuario === 'fez_a_prova' ? 'aguardando' : 'fez_a_prova' });
      await carregar();
    } catch (err) {
      console.error('Erro ao dar baixa na fase:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleDuplicarFase(f: Fase) {
    setMenuFaseId(null);
    setProcessando(f.id);
    try {
      await duplicateFase(f);
      await carregar();
    } catch (err) {
      console.error('Erro ao duplicar fase:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleExcluirFase(f: Fase) {
    setMenuFaseId(null);
    const totalQuestoes = await contarQuestoesDaFase(f.id);
    const avisoQuestoes =
      totalQuestoes > 0
        ? ` Essa fase tem ${totalQuestoes} questão(ões) vinculada(s) — elas NÃO serão apagadas, mas deixam de estar ligadas a essa prova e passam a aparecer soltas no Banco de Questões.`
        : '';
    if (!confirm(`Excluir a fase "${f.tipo_fase}"? Isso apaga também os anexos dela.${avisoQuestoes}`)) return;
    setProcessando(f.id);
    try {
      await deleteFase(f.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir fase:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleDuplicarCargo() {
    if (!cargo) return;
    setMenuCargoAberto(false);
    setProcessando('cargo');
    try {
      const novo = await duplicateCargo(cargo);
      router.push(`/estudo/${params.id}/cargos/${novo.id}`);
    } catch (err) {
      console.error('Erro ao duplicar cargo:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  async function handleExcluirCargo() {
    if (!cargo) return;
    setMenuCargoAberto(false);
    if (!confirm(`Excluir o cargo "${cargo.nome_cargo}"? Isso apaga também as fases e anexos dele.`)) return;
    setProcessando('cargo');
    try {
      await deleteCargo(cargo.id);
      router.push(`/estudo/${params.id}`);
    } catch (err) {
      console.error('Erro ao excluir cargo:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(null);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!cargo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Cargo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}`)}>Voltar</Button>
      </div>
    );
  }

  // Pedido em 17/set/2026: separado o Fluxo do Concurso
  // (marcos administrativos — inscrição, isenção, pagamento,
  // convocação, resultado) da Jornada de Fases e Provas (só o que o
  // usuário estuda e realiza de verdade).
  //
  // Removido o CADEADO em 19/set/2026: todas as fases de prova agora
  // ficam sempre visíveis e clicáveis, sem bloqueio sequencial — o
  // usuário precisa poder entrar em qualquer uma pra treinar e ver o
  // status, mesmo antes de "concluir" as anteriores (igual o Fluxo
  // do Concurso já funcionava, sem trava nenhuma).
  const fasesProva = fases.filter((f) => f.categoria === 'prova');
  const qtdFasesAdministrativas = fases.filter((f) => f.categoria === 'administrativa').length;

  // Só usado pra destacar visualmente qual é a "próxima" na Jornada —
  // não bloqueia mais nada.
  const indiceProximaFase = fasesProva.findIndex((f) => f.situacao_usuario !== 'fez_a_prova');
  const proximaProvaNaSequencia = indiceProximaFase >= 0 ? fasesProva[indiceProximaFase] : null;

  // Contagem Regressiva — pedido em 17/set/2026: reflete
  // o cronograma no geral, não só as provas. Olha TODAS as fases não
  // realizadas (prova + administrativa) e pega a de data mais
  // próxima — sempre a que vence primeiro, seja ela uma inscrição,
  // um pagamento ou a prova em si. Vai naturalmente alternando entre
  // categorias conforme cada uma vai sendo marcada como feita.
  const fasesNaoRealizadasComData = fases.filter((f) => f.situacao_usuario !== 'fez_a_prova' && f.data_fase);
  const proximaFase = fasesNaoRealizadasComData.length > 0
    ? fasesNaoRealizadasComData.reduce((maisProxima, atual) => (atual.data_fase! < maisProxima.data_fase! ? atual : maisProxima))
    : null;

  const diasRestantes = proximaFase?.data_fase ? diasEntreHojeE(proximaFase.data_fase) : null;

  // "Cronograma percorrido" — pedido do mockup, calculado de verdade:
  // dias já passados desde a publicação do edital, sobre o total até a
  // próxima etapa (a mesma da contagem regressiva acima). Sem essa
  // data ou sem próxima fase, não mostra. Corrigido em 22/set/2026
  // (mesmo bug de fuso do diasEntreHojeE) — os 3 pontos (início, fim,
  // hoje) agora são todos contados em dias de calendário completos,
  // nunca misturando milissegundos UTC com "agora" local.
  let cronogramaPercorrido: number | null = null;
  if (proximaFase?.data_fase && concurso?.data_publicacao_edital) {
    const diasDesdeInicio = -diasEntreHojeE(concurso.data_publicacao_edital);
    const diasTotais = diasDesdeInicio + (diasRestantes ?? 0);
    if (diasTotais > 0) cronogramaPercorrido = Math.max(0, Math.min(100, Math.round((diasDesdeInicio / diasTotais) * 100)));
  }

  // Conteúdo Programático — contagem real de tópicos com atividade.
  const todosOsNos: ConteudoItemComFilhos[] = [];
  function coletar(nos: ConteudoItemComFilhos[]) {
    nos.forEach((n) => {
      todosOsNos.push(n);
      coletar(n.filhos);
    });
  }
  coletar(arvore);
  const totalTopicos = todosOsNos.length;
  // Corrigido em 17/set/2026: getDesempenhoPorTopico() cria uma
  // entrada em estatisticasPorTopico pra TODO nó, mesmo com zero
  // respostas ({corretas:0, erradas:0} ainda é um objeto "truthy" em
  // JS) — checar só a existência do objeto contava até tópico nunca
  // praticado como "com atividade". Agora soma corretas+erradas de
  // verdade antes de contar.
  const topicosComAtividade = todosOsNos.filter((n) => {
    const s = estatisticasPorTopico[n.id];
    return s && s.corretas + s.erradas > 0;
  }).length;
  const percentualConteudo = totalTopicos > 0 ? Math.round((topicosComAtividade / totalTopicos) * 100) : 0;

  // Minhas Tentativas
  const tentativasFinalizadas = tentativas.filter((t) => t.finalizado_em).sort((a, b) => new Date(b.finalizado_em!).getTime() - new Date(a.finalizado_em!).getTime());
  const tentativasAndamento = tentativas.filter((t) => !t.finalizado_em);
  const ultimaTentativa = tentativasFinalizadas[0] || null;
  const statsUltima = ultimaTentativa ? estatisticasTentativas[ultimaTentativa.id] : null;

  // Desempenho Geral — acumulado real de todas as tentativas finalizadas.
  const totalRespondidas = Object.values(estatisticasTentativas).reduce((s, e) => s + e.respondidas, 0);
  const totalCorretas = Object.values(estatisticasTentativas).reduce((s, e) => s + e.corretas, 0);
  const percentualAcertoGeral = totalRespondidas > 0 ? Math.round((totalCorretas / totalRespondidas) * 100) : null;

  const hoje = new Date();
  const frase = FRASES_MOTIVACIONAIS[hoje.getDate() % FRASES_MOTIVACIONAIS.length];

  // Status real das inscrições, derivado das datas do concurso — nunca
  // um "Edital Nº" fictício como no mockup. Corrigido em 22/set/2026:
  // comparava hoje.getTime() (momento real) direto com datas-só-dia
  // convertidas em UTC — em fuso negativo (Brasil), "encerradas"
  // aparecia horas antes da meia-noite de verdade do último dia.
  // Agora compara em dias de calendário inteiros.
  let statusInscricao: string | null = null;
  if (concurso?.data_inscricao_inicio && concurso?.data_inscricao_fim) {
    if (diasEntreHojeE(concurso.data_inscricao_inicio) > 0) statusInscricao = 'Inscrições em breve';
    else if (diasEntreHojeE(concurso.data_inscricao_fim) < 0) statusInscricao = 'Inscrições encerradas';
    else statusInscricao = 'Inscrições abertas';
  }

  const HUB_CARDS_BASE = 'bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/30 estudo-shadow flex flex-col justify-between';

  return (
    <div className="pt-6 pb-16 space-y-8">
      {/* 1. Topo contextual e ações */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <nav aria-label="Trilha de Navegação" className="flex items-center flex-wrap gap-2 text-xs text-on-surface-variant">
            <Link href="/estudo" className="hover:text-primary transition-colors flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">home</span> Estudo
            </Link>
            <span className="text-outline-variant">/</span>
            <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">
              {concurso?.nome || 'Concurso'}
            </Link>
            <span className="text-outline-variant">/</span>
            <span className="text-primary font-bold">{cargo.nome_cargo}</span>
          </nav>
        </div>
        <div className="flex items-center flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMenuCargoAberto((v) => !v); }}
                disabled={processando === 'cargo'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-on-surface text-xs font-bold hover:bg-surface-container-low transition-all"
              >
                <span className="material-symbols-outlined text-base">tune</span> Opções do Cargo
              </button>
              {menuCargoAberto && (
                <div className="absolute right-0 top-11 z-20 rounded-xl bg-surface-container-lowest shadow-xl overflow-hidden" style={{ minWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                  <Link href={`/estudo/${params.id}/cargos/${cargo.id}/editar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">edit</span> Editar Cargo
                  </Link>
                  <button type="button" onClick={handleDuplicarCargo} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">content_copy</span> Duplicar Cargo
                  </button>
                  <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fases/novo`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">add</span> Nova Fase do Cargo
                  </Link>
                  <Link href={`/estudo/importar-prova?concurso=${params.id}&cargo=${cargo.id}`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">quiz</span> Importar questões de prova
                  </Link>
                  <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fases/importar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">upload_file</span> Importar Cronograma
                  </Link>
                  <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fases/varias`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">playlist_add</span> Cadastrar Várias Fases
                  </Link>
                  <button type="button" onClick={handleExcluirCargo} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2 text-error">
                    <span className="material-symbols-outlined text-base">delete</span> Excluir Cargo
                  </button>
                </div>
              )}
            </div>
            {faseProva ? (
              <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fases/${faseProva.id}/questoes`} title={faseProva.nome || undefined} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm hover:opacity-90 transition-all">
                <span className="material-symbols-outlined text-base">edit_note</span> Resolver prova
              </Link>
            ) : (
              <Link href={`/estudo/importar-prova?concurso=${params.id}&cargo=${cargo.id}`} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm hover:opacity-90 transition-all">
                <span className="material-symbols-outlined text-base">upload_file</span> Importar prova
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 2. Hero do Cargo */}
      <section className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 border border-outline-variant/30 estudo-shadow relative overflow-hidden">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-primary-container/30 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-20 w-64 h-64 bg-secondary-container/30 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Info principal */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {statusInscricao && (
                <span className="px-3 py-1 rounded-full bg-primary-container text-primary text-xs font-bold inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-primary" /> {statusInscricao}
                </span>
              )}
              {concurso?.banca && (
                <span className="px-2.5 py-1 rounded-full bg-secondary-container/60 text-on-secondary-container text-xs font-bold">
                  Banca {concurso.banca}
                </span>
              )}
            </div>
            <div className="space-y-1">
              <h1 className="font-headline font-bold text-xl md:text-2xl text-on-surface tracking-tight">{cargo.nome_cargo}</h1>
              {concurso && <p className="text-on-surface-variant text-sm">{concurso.nome}{concurso.orgao ? ` · ${concurso.orgao}` : ''}</p>}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {cargo.escolaridade && (
                <div className="p-3 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20">
                  <span className="text-xs text-outline block">Escolaridade</span>
                  <span className="text-sm font-bold text-on-surface">{ESCOLARIDADE_LABEL[cargo.escolaridade]}</span>
                </div>
              )}
              <div className="p-3 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20">
                <span className="text-xs text-outline block">Remuneração</span>
                <span className="text-sm font-bold text-primary">{cargo.remuneracao != null ? `R$ ${cargo.remuneracao.toLocaleString('pt-BR')}` : '—'}</span>
              </div>
              <div className="p-3 rounded-2xl bg-surface-container-low/70 border border-outline-variant/20 col-span-2 sm:col-span-1">
                <span className="text-xs text-outline block">Vagas</span>
                <span className="text-sm font-bold text-on-surface">{cargo.vagas_gerais ?? 0} + {cargo.vagas_cadastro_reserva ?? 0} CR</span>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-2xl bg-primary-fixed/40 border border-primary-container">
              <div className="w-9 h-9 rounded-full bg-surface-container-lowest flex-shrink-0 flex items-center justify-center text-lg shadow-sm">🌸</div>
              <p className="text-on-primary-fixed-variant text-sm font-semibold">&quot;{frase}&quot;</p>
            </div>
          </div>

          {/* Contagem regressiva */}
          <div className="lg:col-span-5 bg-gradient-to-br from-surface-container-low to-primary-container/20 p-5 rounded-3xl border border-outline-variant/30 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-xl bg-primary-container text-primary material-symbols-outlined text-lg">event</span>
                <span className="text-xs uppercase tracking-wider text-primary font-bold">Contagem Regressiva</span>
              </div>
              {proximaFase && (
                <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${proximaFase.categoria === 'prova' ? 'bg-primary-container text-primary' : 'bg-secondary-container text-on-secondary-container'}`}>
                  {proximaFase.categoria === 'prova' ? 'Prova' : 'Marco Administrativo'}
                </span>
              )}
            </div>
            {diasRestantes !== null && proximaFase ? (
              <div className="space-y-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold text-primary tracking-tight">{diasRestantes >= 0 ? diasRestantes : 0}</span>
                  <span className="text-lg font-bold text-on-surface">dias restantes</span>
                </div>
                <p className="text-on-surface-variant text-sm">
                  {proximaFase.tipo_fase.replace(/_/g, ' ')} {proximaFase.categoria === 'prova' ? 'marcada' : 'prevista'} para <strong>{formatDateExtenso(proximaFase.data_fase!)}</strong>
                </p>
              </div>
            ) : (
              <p className="text-on-surface-variant text-sm">Nenhuma prova com data marcada ainda.</p>
            )}
            {cronogramaPercorrido !== null && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-on-surface-variant">
                  <span>Cronograma percorrido</span>
                  <span className="font-bold text-primary">{cronogramaPercorrido}%</span>
                </div>
                <div className="w-full h-2.5 bg-surface-container-highest rounded-full overflow-hidden p-0.5">
                  <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${cronogramaPercorrido}%` }} />
                </div>
                <div className="flex justify-between text-xs text-outline pt-0.5">
                  <span>Publicação do Edital</span>
                  <span>Dia da Prova</span>
                </div>
              </div>
            )}
            <div className="pt-2 flex items-center justify-end border-t border-outline-variant/30">
              <a href="#fases" className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-0.5">
                Ver cronograma <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Plano de Estudos — 25/set/2026 */}
      {planoEstudo !== undefined && (
        <Link href={`/estudo/${params.id}/cargos/${cargo.id}/plano`} className="flex items-center justify-between gap-3 bg-surface-container-lowest rounded-3xl px-5 py-4 border border-outline-variant/30 hover:border-primary/40 transition-colors group">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-2xl bg-primary-container/60 text-primary flex items-center justify-center"><span className="material-symbols-outlined">route</span></span>
            <div>
              <h2 className="text-base font-bold text-on-surface">Plano de Estudos</h2>
              <p className="text-sm text-on-surface-variant">{planoEstudo ? `${planoEstudo.metodo === 'ciclo' ? 'Ciclo de estudos' : planoEstudo.metodo === 'grade' ? 'Grade semanal' : 'Cronograma por datas'} ativo · volta de ${Math.floor(planoEstudo.minutos / 60)}h${planoEstudo.minutos % 60 ? String(planoEstudo.minutos % 60).padStart(2, '0') : ''}` : 'Monte sua rotina: horas por dia, matérias e fases até a prova.'}</p>
            </div>
          </div>
          <span className="text-xs font-bold text-primary flex items-center gap-1 shrink-0">{planoEstudo ? 'Abrir' : 'Criar plano'} <span className="material-symbols-outlined text-base group-hover:translate-x-0.5 transition-transform">arrow_forward</span></span>
        </Link>
      )}

      {/* 3. 4 Hub Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        <Link href={`/estudo/${params.id}/cargos/${cargo.id}/conteudo`} className={`${HUB_CARDS_BASE} tactile-bounce group`}>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-secondary-container/70 flex items-center justify-center text-secondary">
              <span className="material-symbols-outlined">menu_book</span>
            </div>
            <div>
              <h2 className="text-base font-bold text-on-surface">Conteúdo Programático</h2>
              <p className="text-sm text-on-surface-variant mt-1">{totalTopicos} tópicos mapeados · {topicosComAtividade} com atividade</p>
            </div>
            {totalTopicos > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-secondary">Cobertura</span>
                  <span className="text-secondary">{percentualConteudo}%</span>
                </div>
                <div className="w-full h-2 bg-secondary-container/30 rounded-full overflow-hidden">
                  <div className="h-full bg-secondary rounded-full" style={{ width: `${percentualConteudo}%` }} />
                </div>
              </div>
            )}
          </div>
          <div className="pt-4 mt-3 border-t border-surface-container">
            <span className="text-xs font-bold text-secondary group-hover:text-on-surface inline-flex items-center gap-1 transition-colors">
              Ver Matérias <span className="material-symbols-outlined text-base">arrow_forward</span>
            </span>
          </div>
        </Link>

        <div className={`${HUB_CARDS_BASE} bg-gradient-to-br from-primary-fixed/60 via-surface-container-lowest to-surface-container-lowest border-primary-container/80 tactile-bounce`}>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-md shadow-primary/20">
              <span className="material-symbols-outlined">sports_score</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-on-surface">Treinar com Foco no Cargo</h2>
                {concurso?.banca && <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">{concurso.banca}</span>}
              </div>
              <p className="text-sm text-on-surface-variant mt-1">
                Pratica questões do seu acervo geral, focadas nos assuntos deste cargo{totalQuestoesCargo > 0 ? ` (${totalQuestoesCargo} já vinculadas à prova cadastrada)` : ''}
              </p>
            </div>
          </div>
          <div className="pt-4 mt-3 border-t border-primary-container/40 flex items-center gap-2">
            <Link href={`/estudo/${params.id}/cargos/${cargo.id}/treino`} className="flex-1 py-2 px-4 rounded-full bg-primary text-on-primary text-xs font-bold hover:brightness-110 active:scale-95 transition-all flex items-center justify-center gap-1.5 shadow-sm">
              Iniciar Treino Focado <span className="material-symbols-outlined text-sm">play_arrow</span>
            </Link>
            <Link href={`/estudo/${params.id}/cargos/${cargo.id}/desempenho`} title="Ver desempenho detalhado" className="w-9 h-9 shrink-0 rounded-full bg-surface-container-lowest border border-primary-container/60 text-primary flex items-center justify-center hover:bg-primary-container/30 transition-all">
              <span className="material-symbols-outlined text-lg">bar_chart</span>
            </Link>
          </div>
        </div>

        <Link href={`/estudo/${params.id}/cargos/${cargo.id}/tentativas`} className={`${HUB_CARDS_BASE} tactile-bounce group`}>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-tertiary-container flex items-center justify-center text-tertiary">
              <span className="material-symbols-outlined">history_edu</span>
            </div>
            <div>
              <h2 className="text-base font-bold text-on-surface">Minhas Tentativas</h2>
              <p className="text-sm text-on-surface-variant mt-1">{tentativasFinalizadas.length} finalizadas · {tentativasAndamento.length} em andamento</p>
            </div>
            {ultimaTentativa && (
              <div className="bg-surface-container-low p-2.5 rounded-2xl text-xs space-y-1">
                <div className="flex justify-between text-on-surface-variant">
                  <span>Última tentativa:</span>
                  <span className="font-bold text-on-surface">{formatDate(ultimaTentativa.finalizado_em!)}</span>
                </div>
                {statsUltima && statsUltima.respondidas > 0 && (
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Pontuação obtida:</span>
                    <span className="font-bold text-primary">{statsUltima.corretas}/{statsUltima.respondidas} ({Math.round((statsUltima.corretas / statsUltima.respondidas) * 100)}%)</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="pt-4 mt-3 border-t border-surface-container">
            <span className="text-xs font-bold text-tertiary group-hover:text-on-surface inline-flex items-center gap-1 transition-colors">
              Ver Histórico <span className="material-symbols-outlined text-base">arrow_forward</span>
            </span>
          </div>
        </Link>

        <Link href={`/estudo/${params.id}/cargos/${cargo.id}/desempenho`} className={`${HUB_CARDS_BASE} tactile-bounce group`}>
          <div className="space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-primary-container flex items-center justify-center text-primary">
              <span className="material-symbols-outlined">insights</span>
            </div>
            <div>
              <h2 className="text-base font-bold text-on-surface">Desempenho Geral</h2>
              {percentualAcertoGeral !== null ? (
                <p className="text-2xl font-extrabold text-primary mt-1">
                  {percentualAcertoGeral}% <span className="text-sm font-medium text-outline">de acertos</span>
                </p>
              ) : (
                <p className="text-sm text-on-surface-variant mt-1">Ainda sem tentativas respondidas.</p>
              )}
            </div>
          </div>
          <div className="pt-4 mt-3 border-t border-surface-container">
            <span className="text-xs font-bold text-primary group-hover:text-on-surface inline-flex items-center gap-1 transition-colors">
              Ver Gráficos Detalhados <span className="material-symbols-outlined text-base">arrow_forward</span>
            </span>
          </div>
        </Link>
      </section>

      {/* 4. Jornada de Fases e Provas — pedido em
          17/set/2026: só as etapas que o usuário estuda e realiza de
          verdade (Objetiva, Discursiva, TAF...). Os marcos
          administrativos do concurso (inscrição, isenção, pagamento,
          convocação, resultado) ficam pro Fluxo do Concurso, uma aba
          separada a ser construída depois. */}
      <section className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 border border-outline-variant/30 estudo-shadow space-y-6" id="fases">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <span className="text-xs uppercase tracking-wider text-primary font-bold">Fluxo de Aprovação</span>
            </div>
            <h2 className="font-headline font-bold text-lg text-on-surface">Jornada de Fases e Provas</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-outline">{fasesProva.length} etapa(s) cadastrada(s)</span>
            <div className="flex bg-surface-container-low p-1 rounded-full border border-outline-variant/30">
              <span className="px-3 py-1.5 rounded-full text-xs font-bold bg-surface-container-lowest text-primary estudo-shadow flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">lock_clock</span> Jornada de Provas
              </span>
              <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fluxo-concurso`} className="px-3 py-1.5 rounded-full text-xs font-bold text-on-surface-variant hover:text-primary transition-all flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">calendar_month</span> Fluxo do Concurso
              </Link>
            </div>
          </div>
        </div>

        {qtdFasesAdministrativas > 0 && (
          <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fluxo-concurso`} className="text-xs text-on-surface-variant bg-surface-container-low hover:bg-surface-container rounded-lg p-2.5 flex items-center justify-between gap-2 transition-colors">
            <span>{qtdFasesAdministrativas} marco(s) administrativo(s) desse concurso (inscrição, isenção, pagamento, resultado...) ficam na aba Fluxo do Concurso.</span>
            <span className="material-symbols-outlined text-sm text-primary shrink-0">arrow_forward</span>
          </Link>
        )}

        {fasesProva.length === 0 ? (
          <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
            <span className="material-symbols-outlined text-3xl text-outline">event_available</span>
            <p className="text-on-surface-variant text-sm">Nenhuma prova cadastrada ainda.</p>
          </div>
        ) : (
          <div className="relative space-y-5 before:absolute before:left-4 sm:before:left-[18px] before:top-4 before:bottom-4 before:w-1 before:bg-surface-container-highest before:rounded-full">
            {fasesProva.map((f, i) => {
              const estilo = estiloNo(f.situacao_usuario, f.id === proximaProvaNaSequencia?.id);
              return (
                <div key={f.id} className="relative pl-12 sm:pl-14">
                  <div className={`absolute left-0 top-0.5 w-9 h-9 rounded-full font-bold flex items-center justify-center shadow-sm ${estilo.pill}`}>
                    {i + 1}
                  </div>
                  <div className={`bg-surface-container-low/60 rounded-2xl p-4 sm:p-5 border ${estilo.borda} space-y-3`}>
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${estilo.badgeCor}`}>{estilo.badge}</span>
                        </div>
                        <Link href={linkDaFase(params.id, cargo.id, f)} className="font-headline font-bold text-lg text-on-surface hover:underline block mt-1">
                          {f.tipo_fase.replace(/_/g, ' ')}
                        </Link>
                        {f.data_fase && (
                          <p className="text-on-surface-variant text-sm flex items-center gap-1.5 mt-0.5">
                            <span className="material-symbols-outlined text-sm">calendar_today</span> {formatDate(f.data_fase)}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={processando === f.id}
                          onClick={() => handleMarcarRealizadaFase(f)}
                          title={f.situacao_usuario === 'fez_a_prova' ? 'Realizada — clique para desmarcar' : 'Marcar como realizada'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all disabled:opacity-50 ${f.situacao_usuario === 'fez_a_prova' ? 'bg-secondary-container text-on-secondary-container' : 'bg-primary-container text-primary hover:opacity-80'}`}
                        >
                          <span className="material-symbols-outlined text-lg">check_circle</span>
                        </button>
                        <Link href={linkDaFase(params.id, cargo.id, f)} title="Ver Detalhes / Treinar" className="w-8 h-8 rounded-full bg-tertiary-container text-tertiary hover:opacity-80 transition-all flex items-center justify-center">
                          <span className="material-symbols-outlined text-lg">visibility</span>
                        </Link>
                        {/* Mover ordem manualmente — pedido por o dono
                            em 19/set/2026: pra quando o edital ainda
                            não define a data de uma fase, mas o
                            usuário já sabe que ela existe e quer
                            posicionar ela onde achar melhor. */}
                        <button
                          type="button"
                          disabled={processando === f.id || i === 0}
                          onClick={() => handleMoverFase(i, -1)}
                          title="Mover pra cima"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-all disabled:opacity-30"
                        >
                          <span className="material-symbols-outlined text-lg">arrow_upward</span>
                        </button>
                        <button
                          type="button"
                          disabled={processando === f.id || i === fasesProva.length - 1}
                          onClick={() => handleMoverFase(i, 1)}
                          title="Mover pra baixo"
                          className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-all disabled:opacity-30"
                        >
                          <span className="material-symbols-outlined text-lg">arrow_downward</span>
                        </button>
                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setMenuFaseId(menuFaseId === f.id ? null : f.id); }}
                            className="p-2 rounded-full hover:bg-surface-variant text-on-surface-variant"
                            aria-label="Mais opções"
                          >
                            <span className="material-symbols-outlined text-lg">more_vert</span>
                          </button>
                          {menuFaseId === f.id && (
                            <div className="absolute right-0 top-10 z-20 rounded-xl bg-surface-container-lowest shadow-xl overflow-hidden" style={{ minWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                              <Link href={`/estudo/${params.id}/cargos/${cargo.id}/fases/${f.id}/editar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                                <span className="material-symbols-outlined text-base">edit</span> Editar
                              </Link>
                              <button type="button" disabled={processando === f.id} onClick={() => handleDuplicarFase(f)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2">
                                <span className="material-symbols-outlined text-base">content_copy</span> Duplicar
                              </button>
                              <button type="button" disabled={processando === f.id} onClick={() => handleExcluirFase(f)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-surface-container flex items-center gap-2 text-error">
                                <span className="material-symbols-outlined text-base">delete</span> Excluir
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {f.situacao_usuario === 'fez_a_prova' && f.nota != null ? (
                      <div className="bg-secondary-container rounded-lg px-4 py-2.5 flex justify-between items-center">
                        <span className="text-on-secondary-container text-sm">Nota Final{f.resultado_status ? ` · ${f.resultado_status}` : ''}</span>
                        <span className="font-headline font-bold text-lg text-on-secondary-container">{f.nota}</span>
                      </div>
                    ) : f.situacao_usuario === 'aguardando' ? (
                      <div className="bg-surface-container-lowest rounded-lg px-4 py-2.5 border border-outline-variant/30 flex items-center gap-2.5 text-sm text-on-surface-variant">
                        <span className="material-symbols-outlined text-primary text-lg">schedule</span> Aguardando realização
                      </div>
                    ) : (
                      <div className="bg-surface-container-lowest rounded-lg px-4 py-2.5 border border-outline-variant/30 text-sm text-on-surface-variant">
                        Não realizada
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col items-center justify-center text-center pt-2">
          <div className="w-20 h-20 mb-2">
            <IconeEstudo icone="workspace_premium" tamanho={36} className="w-full h-full" />
          </div>
          <p className="font-headline font-bold text-primary text-sm">Aprovação à vista!</p>
          <p className="text-on-surface-variant text-xs max-w-sm mt-0.5">Cada etapa concluída é um passo a mais rumo à aprovação.</p>
        </div>
      </section>
    </div>
  );
}
