'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { getCargoById, getConcursoById, getPlanoAtivo, getConteudoProgramatico, getSessaoAtiva, getSessoes, getQuestoesResolvidas, getMateriais, atualizarPlano, atualizarPlanoMateria, getRevisoesPendentes, gerarRevisoes, marcarRevisoesFeitas } from '@/lib/supabase/estudo';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import { formatarMinutos, diasEntre, voltasAteProva, minutosSemana, mapaTopicoMateria, resumirDesempenho, segundosDecorridos, formatarCronometro, diaLocal, DIA_POR_INDICE, DIAS, DIA_LABEL, somarDias, semanaISO, montarGradeSemanal, montarCronograma, type ResumoMateria, type ItemCronograma } from '@/lib/estudo/planoEstudos';
import { SessaoEstudoModal } from '@/components/estudo/plano/SessaoEstudoModal';
import { AcervoMateriais } from '@/components/estudo/AcervoMateriais';
import type { Cargo, Concurso, PlanoEstudo, PlanoMateria, PlanoFase, ConteudoItem, SessaoEstudo, QuestoesResolvidasDia, MaterialEstudo, RevisaoEstudo, TipoSessao } from '@/types/estudo';

const METODO_LABEL = { ciclo: 'Ciclo de estudos', grade: 'Grade semanal', cronograma: 'Cronograma por datas' };

/** Plano de Estudos — visão geral (etapa 1, 25/set/2026), a partir da
 *  tela 1 do Stitch. Mostra só o que já tem dado real: fases (a atual é
 *  calculada pela data), ciclo com o ponteiro, matérias e acervo. */
export default function PlanoPage({ params }: { params: { id: string; cargoId: string } }) {
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [dados, setDados] = useState<{ plano: PlanoEstudo; materias: PlanoMateria[]; fases: PlanoFase[] } | null>(null);
  const [conteudo, setConteudo] = useState<ConteudoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessaoAtiva, setSessaoAtiva] = useState<SessaoEstudo | null>(null);
  const [sessoes, setSessoes] = useState<SessaoEstudo[]>([]);
  const [banco, setBanco] = useState<QuestoesResolvidasDia[]>([]);
  const [materiais, setMateriais] = useState<MaterialEstudo[]>([]);
  const [modal, setModal] = useState<{ materiaId: string | null; topicoId?: string | null; tipo?: TipoSessao } | null>(null);
  const [revisoes, setRevisoes] = useState<RevisaoEstudo[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now());

  const carregar = useCallback(async () => {
    const [cg, plano, ct, mats] = await Promise.all([getCargoById(params.cargoId), getPlanoAtivo(params.cargoId), getConteudoProgramatico(params.cargoId), getMateriais({ cargoId: params.cargoId })]);
    setCargo(cg);
    setDados(plano);
    setConteudo(ct);
    setMateriais(mats);
    if (cg && !concurso) setConcurso(await getConcursoById(cg.concurso_id));
    if (plano) {
      const desde = `${plano.plano.data_inicio}T00:00:00-03:00`;
      const [ativa, lista, q, revs] = await Promise.all([getSessaoAtiva(plano.plano.id), getSessoes(plano.plano.id, desde), getQuestoesResolvidas(desde, new Date(Date.now() + 86400000).toISOString()), getRevisoesPendentes(plano.plano.id, hojeISOLocal())]);
      setRevisoes(revs);
      setSessaoAtiva(ativa);
      setSessoes(lista);
      setBanco(q);
    }
    setLoading(false);
  }, [params.cargoId, concurso]);

  useEffect(() => { carregar(); }, [carregar]);
  useEffect(() => {
    if (!sessaoAtiva || sessaoAtiva.pausado_em) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sessaoAtiva]);

  const topicoMateria = useMemo(() => (dados ? mapaTopicoMateria(conteudo, dados.materias) : new Map<string, string>()), [conteudo, dados]);
  const grade = useMemo(() => (dados && dados.plano.metodo === 'grade' ? montarGradeSemanal(dados.plano, dados.materias) : null), [dados]);
  const cronograma = useMemo(() => (dados && dados.plano.metodo === 'cronograma' ? montarCronograma(dados.plano, dados.materias, conteudo, dados.fases[1]?.data_fim || null) : null), [dados, conteudo]);
  const topicosEstudados = useMemo(() => new Set(sessoes.map((x) => x.topico_id).filter((x): x is string => !!x)), [sessoes]);
  const desempenho = useMemo(() => (dados ? resumirDesempenho(dados.plano, sessoes, banco, topicoMateria) : null), [dados, sessoes, banco, topicoMateria]);

  /** Depois de salvar uma sessão: atualiza o "onde parei" da matéria e,
   *  se ela era o bloco atual do ciclo e as horas da volta foram
   *  cumpridas, avança o ciclo (virando a volta no fim da sequência). */
  async function aposSessao(concluida?: SessaoEstudo) {
    // Revisões: sessão de revisão dá baixa nas pendentes da matéria (e do
    // tópico, se informado); outras sessões agendam 24h/7d/30d.
    if (concluida && dados && concluida.materia_id) {
      if (concluida.tipo === 'revisao') {
        const baixar = revisoes.filter((r) => r.materia_id === concluida.materia_id && (!concluida.topico_id || !r.topico_id || r.topico_id === concluida.topico_id)).map((r) => r.id);
        await marcarRevisoesFeitas(baixar);
      } else {
        await gerarRevisoes(dados.plano, concluida);
      }
    }
    if (concluida && dados && concluida.materia_id && dados.plano.metodo === 'ciclo') {
      const materias = dados.materias;
      const m = materias.find((x) => x.id === concluida.materia_id);
      if (m) await atualizarPlanoMateria(m.id, { onde_parei: concluida.onde_parei, topico_atual_id: concluida.topico_id || m.topico_atual_id });
      const ponteiro = dados.plano.ponteiro_ciclo % materias.length;
      if (m && materias[ponteiro]?.id === m.id) {
        const feitos = sessoes.filter((x) => x.materia_id === m.id && x.volta === dados.plano.volta_atual && x.id !== concluida.id).reduce((a, x) => a + (x.minutos || 0), 0) + (concluida.minutos || 0);
        if (feitos >= m.minutos_por_volta) {
          const proximo = ponteiro + 1;
          const viraVolta = proximo >= materias.length;
          await atualizarPlano(dados.plano.id, { ponteiro_ciclo: viraVolta ? 0 : proximo, volta_atual: dados.plano.volta_atual + (viraVolta ? 1 : 0) });
          setAviso(viraVolta ? `Volta ${dados.plano.volta_atual} concluída! Começando a volta ${dados.plano.volta_atual + 1}.` : `Bloco de ${m.nome} concluído (${formatarMinutos(feitos)}). Próximo: ${materias[proximo].nome}.`);
        } else {
          setAviso(`Sessão salva. ${m.nome}: ${formatarMinutos(feitos)} de ${formatarMinutos(m.minutos_por_volta)} nesta volta.`);
        }
      }
    }
    await carregar();
  }

  async function moverPonteiro(delta: number, motivo: string) {
    if (!dados || dados.materias.length === 0) return;
    const n = dados.materias.length;
    const atual = dados.plano.ponteiro_ciclo % n;
    const proximo = atual + delta;
    const viraVolta = proximo >= n;
    await atualizarPlano(dados.plano.id, { ponteiro_ciclo: viraVolta ? 0 : Math.max(0, proximo), volta_atual: dados.plano.volta_atual + (viraVolta ? 1 : 0) });
    setAviso(motivo);
    await carregar();
  }

  if (loading) return <div className="pt-6 max-w-6xl mx-auto"><div className="animate-pulse h-80 bg-surface-container-high rounded-3xl" /></div>;

  const hoje = hojeISOLocal();
  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const materiasAcervo = conteudo.filter((c) => !c.parent_id).map((c) => ({ id: c.id, nome: c.texto }));

  return (
    <div className="pt-6 pb-10 max-w-6xl mx-auto space-y-6">
      <header className="space-y-2">
        <nav className="flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant/80">
          <Link href={`/estudo/${params.id}`} className="hover:text-[#5E4359] truncate max-w-[180px]">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-[14px] text-outline/50">chevron_right</span>
          <Link href={base} className="hover:text-[#5E4359] truncate max-w-[220px]">{cargo?.nome_cargo}</Link>
          <span className="material-symbols-outlined text-[14px] text-outline/50">chevron_right</span>
          <span className="text-[#5E4359] font-bold">Plano de Estudos</span>
        </nav>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#2F2130] tracking-tight">Plano de Estudos</h1>
            <p className="text-sm font-semibold text-on-surface-variant mt-0.5">{cargo?.nome_cargo}{concurso?.banca ? ` · ${concurso.banca}` : ''}</p>
          </div>
          {dados && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#F4EEF5] text-[#5E4359] border border-[#E9DFEA]"><span className="w-1.5 h-1.5 rounded-full bg-[#5E4359]" /> {METODO_LABEL[dados.plano.metodo]}</span>
              {dados.plano.data_prova && diasEntre(hoje, dados.plano.data_prova) >= 0 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200"><span className="material-symbols-outlined text-[14px]">timer</span> {diasEntre(hoje, dados.plano.data_prova)} dias até a prova ({formatDate(dados.plano.data_prova)})</span>
              )}
              <Link href={`${base}/plano/configurar`} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold text-[#5E4359] border border-[#D9CDD8] hover:bg-white"><span className="material-symbols-outlined text-[16px]">tune</span> Editar plano</Link>
            </div>
          )}
        </div>
      </header>

      {!dados ? (
        <section className="bg-white rounded-3xl p-8 border border-[#F0EDF2] shadow-sm text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-[#5E4359]">route</span>
          <h2 className="text-lg font-extrabold text-[#2F2130]">Você ainda não tem um plano para este cargo</h2>
          <p className="text-sm text-on-surface-variant max-w-lg mx-auto">Diga quanto tempo tem por dia e como prefere estudar. O sistema distribui as matérias pelo peso no edital e pela sua dificuldade, com fases até a prova.</p>
          <Link href={`${base}/plano/configurar`} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#5E4359] text-white text-sm font-bold"><span className="material-symbols-outlined text-base">add</span> Criar plano de estudos</Link>
        </section>
      ) : (
        <>
          {aviso && (
            <div className="flex items-center justify-between gap-3 bg-teal-50 border border-teal-200 text-teal-800 rounded-2xl px-4 py-2.5 text-sm font-semibold">
              <span className="flex items-center gap-2"><span className="material-symbols-outlined text-base">celebration</span>{aviso}</span>
              <button type="button" onClick={() => setAviso(null)} className="material-symbols-outlined text-base">close</button>
            </div>
          )}
          <CardHoje plano={dados.plano} materias={dados.materias} desempenho={desempenho} sessaoAtiva={sessaoAtiva} agora={agora} hoje={hoje}
            grade={grade} cronograma={cronograma} topicosEstudados={topicosEstudados} sessoesHoje={sessoes.filter((x) => diaLocal(x.inicio) === hoje)}
            onIniciar={(materiaId, topicoId) => setModal({ materiaId, topicoId })} onConcluirBloco={() => moverPonteiro(1, 'Bloco marcado como concluído.')} />
          <RevisoesHoje revisoes={revisoes} materias={dados.materias} conteudo={conteudo} hoje={hoje}
            onFazer={(r) => setModal({ materiaId: r.materia_id, topicoId: r.topico_id, tipo: 'revisao' })}
            onMarcar={async (ids) => { await marcarRevisoesFeitas(ids); await carregar(); }} />
          <FasesPlano fases={dados.fases} hoje={hoje} provaISO={dados.plano.data_prova} />
          {dados.plano.metodo === 'ciclo' && <CicloPlano plano={dados.plano} materias={dados.materias} hoje={hoje} resumo={desempenho?.porMateria} />}
          {grade && <GradeSemanal grade={grade} materias={dados.materias} hoje={hoje} />}
          {cronograma && <CronogramaSecao itens={cronograma} materias={dados.materias} hoje={hoje} estudados={topicosEstudados} onIniciar={(materiaId, topicoId) => setModal({ materiaId, topicoId })} />}
          <MateriasPlano materias={dados.materias} conteudo={conteudo} resumo={desempenho?.porMateria} hoje={hoje} />
          <RitmoSemanal plano={dados.plano} porDia={desempenho?.porDia} hoje={hoje} />
          {sessaoAtiva && !modal && (
            <button type="button" onClick={() => setModal({ materiaId: sessaoAtiva.materia_id })} className="fixed bottom-24 right-5 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#5E4359] text-white shadow-lg text-sm font-bold">
              <span className={`w-2 h-2 rounded-full ${sessaoAtiva.pausado_em ? 'bg-amber-300' : 'bg-teal-300 animate-pulse'}`} />
              <span className="tabular-nums">{formatarCronometro(segundosDecorridos(sessaoAtiva, agora))}</span>
              <span className="text-xs font-semibold opacity-80 max-w-[140px] truncate">{dados.materias.find((m) => m.id === sessaoAtiva.materia_id)?.nome || 'Sessão'}</span>
            </button>
          )}
          {modal && (
            <SessaoEstudoModal plano={dados.plano} materias={dados.materias} conteudo={conteudo} materiais={materiais} sessaoAtiva={sessaoAtiva}
              materiaInicialId={modal.materiaId} topicoInicialId={modal.topicoId} tipoInicial={modal.tipo} topicoMateria={topicoMateria} onFechar={() => setModal(null)} onMudou={aposSessao} />
          )}
        </>
      )}

      <AcervoMateriais cargoId={params.cargoId} materias={materiasAcervo} />
    </div>
  );
}

function FasesPlano({ fases, hoje, provaISO }: { fases: PlanoFase[]; hoje: string; provaISO: string | null }) {
  if (fases.length === 0) return null;
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">alt_route</span> Fases do planejamento</h2>
        {provaISO && <span className="text-xs font-bold text-[#5E4359] bg-[#F6F1F5] px-3 py-1 rounded-full border border-[#E9DFEA] self-start">Prova: {formatDate(provaISO)}</span>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {fases.map((f, i) => {
          const status = hoje > f.data_fim ? 'concluida' : hoje >= f.data_inicio ? 'atual' : 'futura';
          const ultima = i === fases.length - 1;
          return (
            <div key={f.id} className={`p-4 rounded-2xl space-y-1.5 ${status === 'atual' ? 'bg-[#FCFAF9] border-2 border-[#5E4359]' : ultima ? 'bg-[#FFFAF5] border border-[#FCE6D0]' : 'bg-[#FAF9FB] border border-[#E8E4EC]'}`}>
              <div className="flex items-center justify-between">
                <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded ${status === 'atual' ? 'bg-[#5E4359] text-white' : status === 'concluida' ? 'bg-teal-50 text-teal-700' : 'bg-[#F3F0F5] text-on-surface-variant'}`}>{status === 'atual' ? 'Fase atual' : status === 'concluida' ? 'Concluída' : `Etapa ${i + 1}`}</span>
                <span className="text-[10px] font-bold text-on-surface-variant">{diasEntre(f.data_inicio, f.data_fim) + 1} dias</span>
              </div>
              <h4 className={`text-xs font-extrabold ${status === 'atual' ? 'text-[#5E4359]' : 'text-[#2F2130]'}`}>{i + 1}. {f.nome}</h4>
              <span className="text-[11px] font-bold text-on-surface-variant block">{formatDate(f.data_inicio).slice(0, 5)} a {formatDate(f.data_fim).slice(0, 5)}</span>
              {f.foco && <p className="text-[11px] text-on-surface-variant leading-relaxed">{f.foco}</p>}
              {f.meta_acertos_pct != null && <p className="text-[11px] font-bold text-[#5E4359]">Meta: {f.meta_acertos_pct}% de acertos</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CicloPlano({ plano, materias, hoje, resumo }: { plano: PlanoEstudo; materias: PlanoMateria[]; hoje: string; resumo?: Map<string, ResumoMateria> }) {
  if (materias.length === 0) return null;
  const total = materias.reduce((a, m) => a + m.minutos_por_volta, 0);
  const voltas = plano.data_prova ? voltasAteProva(plano.minutos_por_dia, total, hoje, plano.data_prova) : null;
  const ponteiro = plano.ponteiro_ciclo % materias.length;
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2">
            {plano.metodo === 'ciclo' ? 'Ciclo de estudos' : 'Sequência de estudo'}
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F4EEF5] text-[#5E4359] border border-[#E0D3E1]">Volta {plano.volta_atual}{voltas ? ` de ~${voltas + plano.volta_atual - 1}` : ''}</span>
          </h2>
          <p className="text-xs text-on-surface-variant mt-1">Volta de <strong>{formatarMinutos(total)}</strong> · {formatarMinutos(minutosSemana(plano.minutos_por_dia))} por semana. Se perder um dia, o ciclo continua de onde parou.</p>
        </div>
        <span className="text-xs font-bold text-on-surface-variant bg-[#FAF8FA] px-3 py-1.5 rounded-xl border border-[#EEE8F0] self-start">{materias.length} matérias no ciclo</span>
      </div>
      <div className="overflow-x-auto pb-2 -mx-2 px-2">
        <div className="flex items-center gap-2 min-w-max">
          {materias.map((m, i) => (
            <div key={m.id} className="flex items-center gap-2">
              <div className={`px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 ${i === ponteiro ? 'bg-[#5E4359] text-white ring-4 ring-[#5E4359]/15' : i < ponteiro ? 'bg-teal-50 border border-teal-200 text-teal-700' : m.tipo === 'discursiva' ? 'bg-[#FDECF2] border border-[#F4CDDB] text-[#863753]' : 'bg-white border border-[#E2DCDE] text-on-surface'}`}>
                {i === ponteiro && <span className="material-symbols-outlined text-[15px]">location_on</span>}
                {i < ponteiro && <span className="material-symbols-outlined text-[15px]">check</span>}
                <span className="max-w-[160px] truncate" title={m.nome}>{m.nome}</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${i === ponteiro ? 'bg-white/20' : 'bg-[#F5F2F7] text-on-surface-variant'}`}>{i === ponteiro && resumo?.get(m.id)?.minutosVolta ? `${formatarMinutos(resumo.get(m.id)!.minutosVolta)}/` : ''}{formatarMinutos(m.minutos_por_volta)}{i === ponteiro ? ' · atual' : ''}</span>
              </div>
              {i < materias.length - 1 && <span className="material-symbols-outlined text-[14px] text-outline/40">arrow_forward</span>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function MateriasPlano({ materias, conteudo, resumo, hoje }: { materias: PlanoMateria[]; conteudo: ConteudoItem[]; resumo?: Map<string, ResumoMateria>; hoje: string }) {
  const topicos = (id: string | null) => (id ? conteudo.filter((c) => c.parent_id === id).length : 0);
  const totalQuestoes = Math.round(materias.reduce((a, m) => a + (Number(m.questoes_prova) || 0), 0));
  // Matéria que divide as questões de um bloco do edital (grupo "Nome · total").
  const blocoDe = (m: PlanoMateria) => {
    const g = m.grupo?.match(/^(.*) · (\d+)$/);
    return g ? { nome: g[1], total: Number(g[2]) } : null;
  };
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">menu_book</span> Matérias e distribuição</h2>
        <p className="text-xs text-on-surface-variant mt-0.5">{materias.filter((m) => m.tipo === 'objetiva').length} matérias objetivas{totalQuestoes ? ` (${totalQuestoes} questões)` : ''}{materias.some((m) => m.tipo === 'discursiva') ? ' + discursiva' : ''}. Toda matéria tem tempo mínimo no ciclo.</p>
      </div>
      <div className="overflow-x-auto -mx-6 sm:-mx-7 px-6 sm:px-7">
        <table className="w-full text-left min-w-[920px]">
          <thead>
            <tr className="border-b border-[#F0EDF2] text-[11px] font-extrabold uppercase tracking-wider text-on-surface-variant/70">
              <th className="py-3 pr-3">Matéria</th><th className="py-3 px-2 text-center">Na prova</th><th className="py-3 px-2 text-center">Tópicos</th><th className="py-3 px-2 text-center">Dificuldade</th><th className="py-3 px-2 text-center">Por volta</th><th className="py-3 px-2 text-center">Meta/bloco</th><th className="py-3 px-2 text-center">Estudado</th><th className="py-3 px-2 text-center">Questões</th><th className="py-3 px-2 text-center">% Acertos</th><th className="py-3 pl-2 text-right">Situação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F5F2F7] text-xs font-semibold text-[#2F2130]">
            {materias.map((m) => (
              <tr key={m.id} className={m.tipo === 'discursiva' ? 'bg-[#FDECF2]/40' : 'hover:bg-[#FAF8FA]'}>
                <td className="py-3 pr-3 font-extrabold">{m.nome}</td>
                <td className="py-3 px-2 text-center font-bold">
                  {m.tipo === 'discursiva' ? `${m.pontos_prova ?? '—'} pts` : m.questoes_prova != null ? `${blocoDe(m) ? '~' : ''}${Number(m.questoes_prova).toLocaleString('pt-BR')} q` : '—'}
                  {blocoDe(m) && <span className="block text-[10px] font-semibold text-on-surface-variant whitespace-nowrap" title="Questões do bloco divididas igualmente entre as matérias">de {blocoDe(m)!.total} q · {blocoDe(m)!.nome}</span>}
                </td>
                <td className="py-3 px-2 text-center text-on-surface-variant">{topicos(m.conteudo_id) || '—'}</td>
                <td className="py-3 px-2 text-center text-amber-700 font-bold">{m.dificuldade}/5</td>
                <td className="py-3 px-2 text-center">{formatarMinutos(m.minutos_por_volta)}{m.minutos_ajustado && <span title="Ajustado por você" className="text-[#5E4359]"> ✎</span>}</td>
                <td className="py-3 px-2 text-center text-on-surface-variant">{m.meta_questoes_bloco ? `${m.meta_questoes_bloco} q` : m.tipo === 'discursiva' ? 'redação' : '—'}</td>
                {(() => {
                  const r = resumo?.get(m.id);
                  const pct = r && r.questoes > 0 ? Math.round((r.acertos / r.questoes) * 100) : null;
                  const dias = r?.ultimoDia ? diasEntre(r.ultimoDia, hoje) : null;
                  return (
                    <>
                      <td className="py-3 px-2 text-center">{r?.minutos ? formatarMinutos(r.minutos) : '—'}</td>
                      <td className="py-3 px-2 text-center">{r?.questoes || '—'}</td>
                      <td className={`py-3 px-2 text-center font-extrabold ${pct == null ? 'text-outline' : pct >= 70 ? 'text-teal-700' : pct >= 50 ? 'text-amber-700' : 'text-red-700'}`}>{pct == null ? '—' : `${pct}%`}</td>
                      <td className="py-3 pl-2 text-right">
                        {dias == null
                          ? <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-stone-50 text-stone-500 border border-stone-200">Ainda não estudada</span>
                          : dias >= 7
                            ? <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-red-50 text-red-700 border border-red-200">{dias} dias sem estudar</span>
                            : <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200">{dias === 0 ? 'Estudada hoje' : `Há ${dias} dia${dias === 1 ? '' : 's'}`}</span>}
                      </td>
                    </>
                  );
                })()}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Card "Hoje" — tela 1 do Stitch (seção 2), com dados reais: horas e
 *  questões do dia contra a rotina e a meta; blocos do ciclo a partir do
 *  ponteiro até completar as horas de hoje. */
function CardHoje({ plano, materias, desempenho, sessaoAtiva, agora, hoje, grade, cronograma, topicosEstudados, sessoesHoje, onIniciar, onConcluirBloco }: {
  plano: PlanoEstudo; materias: PlanoMateria[]; desempenho: ReturnType<typeof resumirDesempenho> | null; sessaoAtiva: SessaoEstudo | null; agora: number; hoje: string;
  grade: ReturnType<typeof montarGradeSemanal> | null; cronograma: ItemCronograma[] | null; topicosEstudados: Set<string>; sessoesHoje: SessaoEstudo[];
  onIniciar: (materiaId: string | null, topicoId?: string | null) => void; onConcluirBloco: () => void;
}) {
  if (materias.length === 0) return null;
  const diaSemana = DIA_POR_INDICE[new Date().getDay()];
  const planejado = plano.minutos_por_dia[diaSemana] || 0;
  const dia = desempenho?.porDia.get(hoje);
  const minutosAtiva = sessaoAtiva ? Math.floor(segundosDecorridos(sessaoAtiva, agora) / 60) : 0;
  const feitos = (dia?.minutos || 0) + minutosAtiva;
  const questoes = dia?.questoes || 0;
  const meta = plano.meta_questoes_dia || 0;
  const n = materias.length;
  const ponteiro = plano.ponteiro_ciclo % n;
  const blocos: { m: PlanoMateria; idx: number; restante: number; minutos?: number; topicoId?: string; topicoTexto?: string }[] = [];
  let acumulado = 0;
  if (grade) {
    // Grade: os blocos fixos de hoje, descontando o que já foi feito hoje em cada matéria
    const feitoHoje = new Map<string, number>();
    for (const x of sessoesHoje) if (x.materia_id) feitoHoje.set(x.materia_id, (feitoHoje.get(x.materia_id) || 0) + (x.minutos || 0));
    for (const b of grade[diaSemana]) {
      const m = materias.find((x) => x.id === b.materiaId);
      if (!m) continue;
      const jaFeito = feitoHoje.get(m.id) || 0;
      feitoHoje.set(m.id, Math.max(jaFeito - b.minutos, 0));
      blocos.push({ m, idx: materias.indexOf(m), restante: Math.max(b.minutos - jaFeito, 0), minutos: b.minutos });
    }
  } else if (cronograma) {
    // Cronograma: tópicos de hoje + atrasados ainda não estudados
    for (const it of cronograma.filter((c) => c.data <= hoje && !topicosEstudados.has(c.topicoId)).slice(0, 8)) {
      const m = materias.find((x) => x.id === it.materiaId);
      if (m) blocos.push({ m, idx: materias.indexOf(m), restante: 0, topicoId: it.topicoId, topicoTexto: `${it.data < hoje ? 'Atrasado · ' : ''}${it.topicoTexto}` });
    }
  }
  for (let k = 0; !grade && !cronograma && k < n && (acumulado < Math.max(planejado - feitos, 1) || blocos.length === 0); k++) {
    const idx = (ponteiro + k) % n;
    const m = materias[idx];
    const feitoVolta = k === 0 ? desempenho?.porMateria.get(m.id)?.minutosVolta || 0 : 0;
    const restante = Math.max(m.minutos_por_volta - feitoVolta, 0);
    blocos.push({ m, idx, restante });
    acumulado += restante;
  }
  const dataLonga = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const pctHoras = planejado > 0 ? Math.min(100, Math.round((feitos / planejado) * 100)) : 0;
  const pctQ = meta > 0 ? Math.min(100, Math.round((questoes / meta) * 100)) : 0;

  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-[0_12px_36px_-8px_rgba(45,35,66,0.05)] relative overflow-hidden">
      <div className="absolute -right-20 -top-20 w-60 h-60 bg-[#FFECF4] rounded-full blur-3xl opacity-60 pointer-events-none" />
      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#F5F2F7]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wider bg-[#5E4359] text-white">HOJE</span>
            <h2 className="text-xl font-extrabold text-[#2F2130]">Sua meta de hoje</h2>
          </div>
          <p className="text-xs font-semibold text-on-surface-variant flex items-center gap-1.5 first-letter:uppercase"><span className="material-symbols-outlined text-[15px] text-[#5E4359]">calendar_today</span>{dataLonga} · {grade ? 'grade semanal' : cronograma ? 'cronograma por datas' : `volta ${plano.volta_atual}`}</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 sm:gap-6 bg-[#FAF8FA] p-3.5 rounded-2xl border border-[#F0EAF1]">
          <div className="space-y-1.5 min-w-[170px]">
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="text-on-surface-variant flex items-center gap-1"><span className="material-symbols-outlined text-[15px] text-teal-700">schedule</span> Horas</span>
              <span className="text-[#2F2130] font-extrabold">{formatarMinutos(feitos)} <span className="text-on-surface-variant/60 font-medium">/ {planejado ? formatarMinutos(planejado) : 'folga'}</span></span>
            </div>
            <div className="w-full bg-[#E8E2E9] h-2 rounded-full overflow-hidden"><div className="bg-teal-600 h-full rounded-full transition-all" style={{ width: `${pctHoras}%` }} /></div>
            <div className="flex justify-between text-[10px] font-semibold text-on-surface-variant/70"><span>{pctHoras}% concluído</span><span>{planejado > feitos ? `${formatarMinutos(planejado - feitos)} restante` : planejado ? 'meta de horas cumprida' : 'dia de folga'}</span></div>
          </div>
          <div className="hidden sm:block w-px h-10 bg-[#E2DCE4]" />
          <div className="space-y-1.5 min-w-[170px]">
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="text-on-surface-variant flex items-center gap-1"><span className="material-symbols-outlined text-[15px] text-[#5E4359]">fact_check</span> Questões</span>
              <span className="text-[#2F2130] font-extrabold">{questoes} <span className="text-on-surface-variant/60 font-medium">/ {meta} meta</span></span>
            </div>
            <div className="w-full bg-[#E8E2E9] h-2 rounded-full overflow-hidden"><div className="bg-[#5E4359] h-full rounded-full transition-all" style={{ width: `${pctQ}%` }} /></div>
            <div className="flex justify-between text-[10px] font-semibold text-on-surface-variant/70"><span>{pctQ}% da meta</span><span>{meta > questoes ? `${meta - questoes} pendentes` : 'meta cumprida'}</span></div>
          </div>
        </div>
      </div>

      <div className="relative pt-6 space-y-3.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant/80 flex items-center gap-1.5"><span className="material-symbols-outlined text-[16px]">view_timeline</span> Blocos em sequência de estudo</h3>
        {blocos.length === 0 && <p className="text-sm text-on-surface-variant">{grade ? 'Hoje é dia de folga na sua grade.' : cronograma ? 'Nenhum tópico pendente para hoje. Adiante o próximo ou faça revisões.' : 'Nada planejado.'}</p>}
        {blocos.map(({ m, idx, restante, minutos, topicoId, topicoTexto }, k) => {
          const atual = k === 0 && (grade ? restante > 0 : true);
          const ativa = sessaoAtiva?.materia_id === m.id;
          return (
            <div key={`${m.id}-${k}`} className={`relative p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 ${atual ? 'bg-[#FCFAF9] border-2 border-[#5E4359] shadow-sm' : 'bg-white border border-[#EBE6EE] opacity-90'}`}>
              {atual && <span className="absolute -top-2.5 left-5 bg-[#5E4359] text-white px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wide flex items-center gap-1"><span className="material-symbols-outlined text-[12px]">flag</span> {ativa ? 'EM ANDAMENTO' : 'PRÓXIMO NA FILA'}</span>}
              <div className="flex items-start gap-3.5 pt-1 md:pt-0 min-w-0">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${atual ? 'bg-[#5E4359] text-white' : 'bg-[#F6F5F8] text-[#5A5060] border border-[#ECE7EF]'}`}><span className="material-symbols-outlined text-[20px]">{m.tipo === 'discursiva' ? 'edit_note' : 'menu_book'}</span></div>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#2F2130]">{grade || cronograma ? m.nome : `Bloco ${idx + 1} · ${m.nome}`}</span>
                    {m.meta_questoes_bloco && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F4EEF5] text-[#5E4359] border border-[#E2D4E4]">Meta: {m.meta_questoes_bloco} questões</span>}
                    {cronograma ? null : grade ? (
                      <span className={`text-[11px] font-bold ${restante === 0 ? 'text-teal-700' : 'text-[#5E4359]'}`}>{restante === 0 ? `Feito (${formatarMinutos(minutos || 0)})` : restante < (minutos || 0) ? `${formatarMinutos(restante)} restantes de ${formatarMinutos(minutos || 0)}` : `${formatarMinutos(minutos || 0)} planejada`}</span>
                    ) : (
                      <span className="text-[11px] font-bold text-[#5E4359]">{atual && restante < m.minutos_por_volta ? `${formatarMinutos(restante)} restantes de ${formatarMinutos(m.minutos_por_volta)}` : `${formatarMinutos(m.minutos_por_volta)} planejada`}</span>
                    )}
                  </div>
                  {topicoTexto && <p className="text-xs font-semibold text-[#5E4359]">{topicoTexto}</p>}
                  {m.onde_parei ? <p className="text-xs text-on-surface-variant"><strong className="text-on-surface">Onde parei:</strong> {m.onde_parei}</p> : <p className="text-xs text-outline">Ainda sem registro de onde parou.</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 self-end md:self-center flex-shrink-0">
                {atual && !ativa && !grade && !cronograma && <button type="button" onClick={onConcluirBloco} title="Marcar o bloco como feito e ir para o próximo" className="px-3 py-2 rounded-xl text-xs font-bold text-on-surface-variant border border-[#D9D3DD] hover:bg-[#F9F7FA]">Concluir bloco</button>}
                <button type="button" onClick={() => onIniciar(m.id, topicoId || null)} className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 ${atual ? 'text-white bg-[#5E4359] hover:bg-[#4a3346] shadow-sm' : 'text-on-surface-variant border border-[#D9D3DD] hover:bg-[#F9F7FA]'}`}>
                  <span className="material-symbols-outlined text-[17px]">{ativa ? 'timer' : 'play_arrow'}</span>{ativa ? 'Abrir sessão' : atual ? 'Iniciar sessão' : 'Estudar esta'}
                </button>
              </div>
            </div>
          );
        })}
        <button type="button" onClick={() => onIniciar(null)} className="text-xs font-bold text-[#5E4359] hover:underline flex items-center gap-1"><span className="material-symbols-outlined text-sm">add</span> Registrar sessão de outra matéria ou tempo feito sem cronômetro</button>
      </div>
    </section>
  );
}

/** Ritmo semanal — tela 1 do Stitch (seção 6): planejado × feito, com a
 *  semana ISO calculada (a do modelo estava errada). */
function RitmoSemanal({ plano, porDia, hoje }: { plano: PlanoEstudo; porDia?: Map<string, { minutos: number; questoes: number; acertos: number }>; hoje: string }) {
  const [a, mm, d] = hoje.split('-').map(Number);
  const indice = (new Date(a, mm - 1, d).getDay() + 6) % 7; // segunda = 0
  const segunda = somarDias(hoje, -indice);
  const dias = DIAS.map((dia, i) => ({ dia, data: somarDias(segunda, i) }));
  const planejadoSemana = minutosSemana(plano.minutos_por_dia);
  const feitoSemana = dias.reduce((acc, x) => acc + (porDia?.get(x.data)?.minutos || 0), 0);
  const pct = planejadoSemana ? Math.round((feitoSemana / planejadoSemana) * 100) : 0;
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">date_range</span> Ritmo semanal</h2>
          <p className="text-xs text-on-surface-variant">Semana {semanaISO(hoje)} · {formatDate(segunda).slice(0, 5)} a {formatDate(somarDias(segunda, 6)).slice(0, 5)} · <strong>{formatarMinutos(feitoSemana)} feitas</strong> de {formatarMinutos(planejadoSemana)} planejadas ({pct}%)</p>
        </div>
        <div className="w-full sm:w-44 bg-[#F2EFF3] h-2 rounded-full overflow-hidden"><div className="bg-[#5E4359] h-full rounded-full" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {dias.map(({ dia, data }) => {
          const plan = plano.minutos_por_dia[dia] || 0;
          const feito = porDia?.get(data)?.minutos || 0;
          const passado = data < hoje;
          const ehHoje = data === hoje;
          const estado = !plan && !feito ? 'folga' : feito >= plan && plan ? 'cumprido' : feito > 0 ? 'parcial' : passado ? 'perdido' : 'planejado';
          const cls = ehHoje ? 'bg-[#FAF6F9] border-2 border-[#5E4359]' : estado === 'cumprido' ? 'border border-teal-200' : estado === 'parcial' ? 'bg-amber-50/40 border border-amber-200' : estado === 'perdido' ? 'bg-red-50/40 border border-red-200' : 'border border-[#EBE6EE]';
          const icone = estado === 'cumprido' ? 'check' : estado === 'parcial' ? 'remove' : estado === 'perdido' ? 'close' : estado === 'folga' ? 'weekend' : ehHoje ? 'timer' : 'radio_button_unchecked';
          return (
            <div key={data} className={`p-3 rounded-2xl space-y-1 text-center relative ${cls}`}>
              {ehHoje && <span className="absolute -top-2 left-1/2 -translate-x-1/2 bg-[#5E4359] text-white text-[9px] font-black px-1.5 rounded-full">HOJE</span>}
              <span className="text-[11px] font-bold text-on-surface-variant block">{dia.charAt(0).toUpperCase() + dia.slice(1)} · {data.slice(8)}</span>
              <span className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center material-symbols-outlined text-[15px] ${estado === 'cumprido' ? 'bg-teal-50 text-teal-700' : estado === 'parcial' ? 'bg-amber-50 text-amber-700' : estado === 'perdido' ? 'bg-red-50 text-red-600' : ehHoje ? 'bg-[#5E4359] text-white' : 'bg-[#F5F2F7] text-on-surface-variant/50'}`}>{icone}</span>
              <span className="text-xs font-extrabold block text-[#2F2130]">{feito ? formatarMinutos(feito) : passado || ehHoje ? '0min' : '—'}</span>
              <span className="text-[10px] text-on-surface-variant/70 block">{plan ? `meta: ${formatarMinutos(plan)}` : 'folga'}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Revisões programadas — tela 1 do Stitch (rodapé do card Hoje). */
function RevisoesHoje({ revisoes, materias, conteudo, hoje, onFazer, onMarcar }: { revisoes: RevisaoEstudo[]; materias: PlanoMateria[]; conteudo: ConteudoItem[]; hoje: string; onFazer: (r: RevisaoEstudo) => void; onMarcar: (ids: string[]) => void }) {
  if (revisoes.length === 0) return null;
  const cor: Record<RevisaoEstudo['tipo'], string> = { '24h': 'bg-sky-500', '7d': 'bg-teal-500', '30d': 'bg-amber-500' };
  const atrasadas = revisoes.filter((r) => r.data_prevista < hoje).length;
  return (
    <section className="bg-[#FCFAF9] rounded-3xl p-5 border border-[#F0EDF2] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-2 min-w-0">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[#5E4359] text-[18px]">history_toggle_off</span>
          <span className="text-xs font-extrabold text-[#2F2130] uppercase tracking-wider">Revisões para hoje ({revisoes.length})</span>
          {atrasadas > 0 && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">{atrasadas} atrasada{atrasadas > 1 ? 's' : ''}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {revisoes.slice(0, 12).map((r) => {
            const m = materias.find((x) => x.id === r.materia_id);
            const t = conteudo.find((c) => c.id === r.topico_id);
            return (
              <span key={r.id} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-white border border-[#E9E4EB] text-[11px] font-semibold text-on-surface">
                <span className={`w-2 h-2 rounded-full ${cor[r.tipo]}`} />
                <strong>{r.tipo}:</strong> <span className="max-w-[220px] truncate">{m?.nome || 'Matéria'}{t ? ` — ${t.texto}` : ''}</span>
                <button type="button" onClick={() => onFazer(r)} title="Fazer a revisão agora" className="ml-1 px-1.5 rounded text-[#5E4359] hover:bg-[#F3EBF4] font-bold">fazer</button>
                <button type="button" onClick={() => onMarcar([r.id])} title="Marcar como feita" className="material-symbols-outlined text-[15px] text-outline hover:text-teal-700">check</button>
              </span>
            );
          })}
        </div>
      </div>
      <button type="button" onClick={() => onMarcar(revisoes.map((r) => r.id))} className="self-start lg:self-center px-4 py-2 rounded-full text-xs font-bold text-[#5E4359] bg-[#F3EBF4] hover:bg-[#EBDCEE] border border-[#DECADE] flex items-center gap-1.5 shrink-0">
        <span className="material-symbols-outlined text-[15px]">done_all</span> Marcar todas como feitas
      </button>
    </section>
  );
}

/** Grade semanal fixa (método "grade"). */
function GradeSemanal({ grade, materias, hoje }: { grade: ReturnType<typeof montarGradeSemanal>; materias: PlanoMateria[]; hoje: string }) {
  const [a, m, d] = hoje.split('-').map(Number);
  const hojeDia = DIA_POR_INDICE[new Date(a, m - 1, d).getDay()];
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">calendar_view_week</span> Sua grade semanal</h2>
      <div className="grid grid-cols-1 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {DIAS.map((dia) => (
          <div key={dia} className={`rounded-2xl p-3 space-y-1.5 ${dia === hojeDia ? 'border-2 border-[#5E4359] bg-[#FAF6F9]' : 'border border-[#EBE6EE]'}`}>
            <p className={`text-[11px] font-extrabold ${dia === hojeDia ? 'text-[#5E4359]' : 'text-on-surface-variant'}`}>{DIA_LABEL[dia]}</p>
            {grade[dia].length === 0 ? <p className="text-[11px] text-outline">Folga</p> : grade[dia].map((b, i) => {
              const mat = materias.find((x) => x.id === b.materiaId);
              return <p key={i} className={`text-[11px] rounded-lg px-2 py-1 ${mat?.tipo === 'discursiva' ? 'bg-[#FDECF2] text-[#863753]' : 'bg-[#F5F2F7] text-on-surface'}`}><strong>{formatarMinutos(b.minutos)}</strong> · {mat?.nome}</p>;
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Cronograma por datas (método "cronograma"): próximos 14 dias. */
function CronogramaSecao({ itens, materias, hoje, estudados, onIniciar }: { itens: ItemCronograma[]; materias: PlanoMateria[]; hoje: string; estudados: Set<string>; onIniciar: (materiaId: string, topicoId: string) => void }) {
  const feitos = itens.filter((i) => estudados.has(i.topicoId)).length;
  const atrasados = itens.filter((i) => i.data < hoje && !estudados.has(i.topicoId)).length;
  const proximos = Array.from(new Set(itens.filter((i) => i.data >= hoje).map((i) => i.data))).slice(0, 14);
  return (
    <section className="bg-white rounded-3xl p-6 sm:p-7 border border-[#F0EDF2] shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-[#2F2130] flex items-center gap-2"><span className="material-symbols-outlined text-[#5E4359]">date_range</span> Cronograma por datas</h2>
        <div className="flex items-center gap-2 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200">{feitos}/{itens.length} tópicos estudados</span>
          {atrasados > 0 && <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">{atrasados} atrasados</span>}
        </div>
      </div>
      {itens.length === 0 ? <p className="text-sm text-on-surface-variant">Cadastre os tópicos no conteúdo programático para montar o cronograma.</p> : (
        <div className="space-y-2">
          {proximos.map((data) => (
            <div key={data} className="flex gap-3 items-start">
              <span className={`w-20 shrink-0 text-[11px] font-extrabold pt-1 ${data === hoje ? 'text-[#5E4359]' : 'text-on-surface-variant'}`}>{data === hoje ? 'Hoje' : formatDate(data).slice(0, 5)}</span>
              <div className="flex flex-wrap gap-1.5 flex-1">
                {itens.filter((i) => i.data === data).map((i) => {
                  const ok = estudados.has(i.topicoId);
                  const mat = materias.find((x) => x.id === i.materiaId);
                  return (
                    <button key={i.topicoId} type="button" onClick={() => onIniciar(i.materiaId, i.topicoId)} title={`${mat?.nome} — estudar agora`} className={`text-[11px] rounded-lg px-2 py-1 text-left border ${ok ? 'bg-teal-50 border-teal-200 text-teal-800 line-through' : 'bg-[#F5F2F7] border-transparent text-on-surface hover:border-[#5E4359]/30'}`}>
                      <strong className="font-bold">{mat?.nome.split(' ').slice(0, 3).join(' ')}:</strong> {i.topicoTexto}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
