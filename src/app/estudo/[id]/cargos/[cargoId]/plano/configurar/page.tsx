'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  getCargoById, getConcursoById, getFases, getConteudoProgramatico, getPlanoAtivo, salvarPlanoCompleto,
  getQuestoesPrevistasPorMateria, getDiscursivaConfig,
} from '@/lib/supabase/estudo';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import {
  DIAS, DIA_LABEL, distribuirVolta, metaQuestoesBloco, formatarMinutos, minutosSemana, sugerirFases,
  voltasAteProva, avaliarCarga, diasEntre, type FaseSugerida,
} from '@/lib/estudo/planoEstudos';
import type { Cargo, Concurso, Fase, DiaSemana, MetodoPlano, PlanoMateria } from '@/types/estudo';

type MateriaForm = Pick<PlanoMateria, 'conteudo_id' | 'nome' | 'tipo' | 'questoes_prova' | 'pontos_prova' | 'dificuldade' | 'minutos_por_volta' | 'minutos_ajustado' | 'meta_questoes_bloco' | 'grupo'> & { incluir: boolean; topicos: number; chave: string };

const PASSOS = ['Rotina', 'Método', 'Matérias', 'Fases e metas'];
const METODOS: { valor: MetodoPlano; titulo: string; icone: string; vantagem: string; atencao: string }[] = [
  { valor: 'ciclo', titulo: 'Ciclo de estudos', icone: 'all_inclusive', vantagem: 'Sem dia fixo: se faltar um dia, o ciclo continua de onde parou, sem acumular matéria.', atencao: 'Precisa registrar as sessões para o ponteiro andar.' },
  { valor: 'grade', titulo: 'Grade semanal', icone: 'calendar_view_week', vantagem: 'Cada matéria em dias fixos: cria hábito e previsibilidade.', atencao: 'Perdeu o dia, a matéria só volta na semana seguinte.' },
  { valor: 'cronograma', titulo: 'Cronograma por datas', icone: 'date_range', vantagem: 'Tópico por tópico distribuído em datas até a prova.', atencao: 'Atrasos se acumulam e podem gerar ansiedade.' },
];
const ATALHOS_HORAS = [0, 60, 120, 180, 240];

/** Assistente de criação do Plano de Estudos — 25/set/2026, a partir da
 *  tela 2 do Stitch (auditada). Genérico: as matérias vêm do conteúdo
 *  programático do cargo, a data da prova das fases, as questões por
 *  matéria das regras de aprovação (quando cadastradas) e a discursiva
 *  das regras do edital. Todas as contas saem de lib/estudo/planoEstudos. */
export default function ConfigurarPlanoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [passo, setPasso] = useState(0);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [fasesProva, setFasesProva] = useState<Fase[]>([]);
  const [planoId, setPlanoId] = useState<string | null>(null);

  const [minutosDia, setMinutosDia] = useState<Record<DiaSemana, number>>({ seg: 120, ter: 120, qua: 120, qui: 120, sex: 120, sab: 180, dom: 0 });
  const [bloco, setBloco] = useState(60);
  const [dataInicio, setDataInicio] = useState(hojeISOLocal());
  const [faseProvaId, setFaseProvaId] = useState('');
  const [dataProva, setDataProva] = useState('');
  const [metodo, setMetodo] = useState<MetodoPlano>('ciclo');
  const [materias, setMaterias] = useState<MateriaForm[]>([]);
  const [minutosVolta, setMinutosVolta] = useState<number | null>(null);
  const [fases, setFases] = useState<FaseSugerida[]>([]);
  const [revisoes, setRevisoes] = useState({ r24: true, r7: true, r30: true });
  const [metaDia, setMetaDia] = useState<number | null>(null);

  useEffect(() => {
    async function carregar() {
      const [cg, todasFases, conteudo, existente] = await Promise.all([getCargoById(params.cargoId), getFases(params.cargoId), getConteudoProgramatico(params.cargoId), getPlanoAtivo(params.cargoId)]);
      setCargo(cg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      const provas = todasFases.filter((f) => f.categoria === 'prova');
      setFasesProva(provas);
      const hoje = hojeISOLocal();
      const proxima = provas.filter((f) => f.data_fase && f.data_fase >= hoje).sort((a, b) => (a.data_fase || '').localeCompare(b.data_fase || ''))[0];

      const raizes = conteudo.filter((c) => !c.parent_id && !(c as { fora_do_edital?: boolean }).fora_do_edital);
      const filhos = (id: string) => conteudo.filter((c) => c.parent_id === id).length;
      const { porMateria, porNome, grupoPorMateria } = await getQuestoesPrevistasPorMateria(provas.map((f) => f.id));
      const base: MateriaForm[] = raizes.map((r) => ({
        chave: r.id, conteudo_id: r.id, nome: r.texto, tipo: 'objetiva', incluir: true, topicos: filhos(r.id),
        questoes_prova: porMateria[r.id] ?? porNome[r.texto.trim().toLowerCase()] ?? null, pontos_prova: null,
        dificuldade: 3, minutos_por_volta: 60, minutos_ajustado: false, meta_questoes_bloco: null, grupo: grupoPorMateria[r.id] ?? null,
      }));
      // Discursiva: entra quando alguma fase de prova tem regras de discursiva
      for (const f of provas) {
        const cfg = await getDiscursivaConfig(f.id);
        if (cfg) { base.push({ chave: `disc-${f.id}`, conteudo_id: null, nome: 'Discursiva', tipo: 'discursiva', incluir: true, topicos: 0, questoes_prova: null, pontos_prova: cfg.nota_maxima, dificuldade: 3, minutos_por_volta: 60, minutos_ajustado: false, meta_questoes_bloco: null, grupo: null }); break; }
      }

      if (existente) {
        const p = existente.plano;
        setPlanoId(p.id);
        setMinutosDia(p.minutos_por_dia);
        setBloco(p.bloco_minutos);
        setDataInicio(p.data_inicio);
        setMetodo(p.metodo);
        setFaseProvaId(p.fase_prova_id || '');
        setDataProva(p.data_prova || '');
        setRevisoes({ r24: p.revisao_24h, r7: p.revisao_7d, r30: p.revisao_30d });
        setMetaDia(p.meta_questoes_dia);
        const porNomeExistente = new Map(existente.materias.map((m) => [m.nome, m]));
        setMaterias(base.map((b) => {
          const e = porNomeExistente.get(b.nome);
          return e ? { ...b, questoes_prova: e.questoes_prova, pontos_prova: e.pontos_prova, dificuldade: e.dificuldade, minutos_por_volta: e.minutos_por_volta, minutos_ajustado: e.minutos_ajustado, grupo: e.grupo ?? b.grupo, incluir: true } : { ...b, incluir: existente.materias.length === 0 };
        }));
        setFases(existente.fases.map((f) => ({ nome: f.nome, data_inicio: f.data_inicio, data_fim: f.data_fim, foco: f.foco || '', meta_acertos_pct: f.meta_acertos_pct })));
      } else {
        setMaterias(base);
        if (proxima) { setFaseProvaId(proxima.id); setDataProva(proxima.data_fase || ''); }
      }
      setLoading(false);
    }
    carregar();
  }, [params.cargoId]);

  const semana = minutosSemana(minutosDia);
  const carga = avaliarCarga(minutosDia);
  const volta = minutosVolta ?? semana;
  const incluidas = materias.filter((m) => m.incluir);
  const distribuicao = useMemo(() => distribuirVolta(incluidas, volta), [incluidas, volta]);
  const totalVolta = distribuicao.reduce((a, m) => a + m, 0);
  const voltas = dataProva ? voltasAteProva(minutosDia, totalVolta, dataInicio, dataProva) : 0;
  const metaSugerida = useMemo(() => {
    if (semana === 0 || totalVolta === 0) return 0;
    const porVolta = incluidas.reduce((a, m, i) => a + (metaQuestoesBloco(distribuicao[i], m.tipo) || 0), 0);
    return Math.round((porVolta * (semana / totalVolta)) / 7);
  }, [incluidas, distribuicao, semana, totalVolta]);

  function irPara(p: number) {
    if (p === 3 && fases.length === 0 && dataProva) setFases(sugerirFases(dataInicio, dataProva));
    setPasso(p);
  }

  async function salvar() {
    setSalvando(true);
    try {
      const listaMaterias = incluidas.map((m, i) => ({
        conteudo_id: m.conteudo_id, nome: m.nome, tipo: m.tipo, questoes_prova: m.questoes_prova, pontos_prova: m.pontos_prova,
        dificuldade: m.dificuldade, minutos_por_volta: distribuicao[i], minutos_ajustado: m.minutos_ajustado,
        meta_questoes_bloco: metaQuestoesBloco(distribuicao[i], m.tipo), ordem_ciclo: i, grupo: m.grupo || null,
        topico_atual_id: null, onde_parei: null,
      }));
      await salvarPlanoCompleto(params.cargoId, {
        metodo, minutos_por_dia: minutosDia, bloco_minutos: bloco, data_inicio: dataInicio, data_prova: dataProva || null,
        fase_prova_id: faseProvaId || null, meta_questoes_dia: metaDia ?? metaSugerida,
        revisao_24h: revisoes.r24, revisao_7d: revisoes.r7, revisao_30d: revisoes.r30,
      }, listaMaterias, fases.map((f, i) => ({ ordem: i, nome: f.nome, data_inicio: f.data_inicio, data_fim: f.data_fim, foco: f.foco || null, meta_acertos_pct: f.meta_acertos_pct })), planoId);
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}/plano`);
    } catch (err) {
      console.error('Erro salvando plano de estudos:', err);
      alert('Não deu pra salvar o plano agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  if (loading) return <div className="pt-6 max-w-5xl mx-auto"><div className="animate-pulse h-80 bg-surface-container-high rounded-3xl" /></div>;

  const mudarMateria = (chave: string, mudanca: Partial<MateriaForm>) => setMaterias((atual) => atual.map((m) => (m.chave === chave ? { ...m, ...mudanca } : m)));
  const diasProva = dataProva ? diasEntre(hojeISOLocal(), dataProva) : null;

  return (
    <div className="pt-6 pb-10 max-w-5xl mx-auto space-y-6">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="text-xs font-semibold text-outline hover:text-primary inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">arrow_back</span> {cargo?.nome_cargo}</Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#5E4359] tracking-tight mt-1">{planoId ? 'Editar Plano de Estudos' : 'Criar Plano de Estudos'}</h1>
          <p className="text-sm text-on-surface-variant mt-1">Monte sua rotina e o sistema distribui as matérias até a prova{dataProva ? ` (${formatDate(dataProva)})` : ''}.</p>
        </div>
        {concurso && (
          <div className="inline-flex items-center gap-2 bg-white px-4 py-2 rounded-2xl border border-[#F0EDF2] shadow-sm shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
            <div>
              <span className="block text-[11px] font-bold text-outline uppercase tracking-wider">Edital</span>
              <span className="text-[13px] font-bold text-[#5E4359]">{concurso.banca || concurso.nome}{diasProva != null && diasProva >= 0 ? ` · ${diasProva} dias` : ''}</span>
            </div>
          </div>
        )}
      </header>

      {/* Stepper */}
      <ol className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white rounded-3xl border border-[#F0EDF2] shadow-sm p-3.5">
        {PASSOS.map((nome, i) => (
          <li key={nome}>
            <button type="button" onClick={() => irPara(i)} className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors ${i === passo ? 'border-2 border-[#5E4359] bg-white' : i < passo ? 'bg-[#EAF5F5] border border-[#CDEAE9]' : 'bg-surface-container-low border border-transparent'}`}>
              <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm font-bold ${i === passo ? 'bg-[#5E4359] text-white' : i < passo ? 'bg-secondary text-white' : 'bg-surface-container-highest text-outline'}`}>
                {i < passo ? <span className="material-symbols-outlined text-base">check</span> : i + 1}
              </span>
              <span className={`text-[13px] font-bold truncate ${i === passo ? 'text-[#5E4359]' : 'text-on-surface'}`}>{nome}</span>
            </button>
          </li>
        ))}
      </ol>

      <section className="bg-white rounded-3xl border border-[#F0EDF2] shadow-sm p-6 sm:p-8 space-y-6">
        {passo === 0 && (
          <>
            <h2 className="text-xl font-bold text-on-surface">Rotina semanal</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {DIAS.map((d) => (
                <div key={d} className="bg-surface rounded-2xl p-3 border border-[#F0EDF2] text-center space-y-2">
                  <span className="block text-xs font-bold text-on-surface">{DIA_LABEL[d]}</span>
                  <div className="flex items-center justify-center gap-1">
                    <button type="button" onClick={() => setMinutosDia((a) => ({ ...a, [d]: Math.max(0, a[d] - 30) }))} className="w-6 h-6 rounded-full bg-white border border-[#F0EDF2] text-xs font-bold">−</button>
                    <span className="text-sm font-extrabold text-[#5E4359] w-12">{formatarMinutos(minutosDia[d])}</span>
                    <button type="button" onClick={() => setMinutosDia((a) => ({ ...a, [d]: Math.min(480, a[d] + 30) }))} className="w-6 h-6 rounded-full bg-white border border-[#F0EDF2] text-xs font-bold">+</button>
                  </div>
                  <div className="flex flex-wrap justify-center gap-0.5">
                    {ATALHOS_HORAS.map((m) => <button key={m} type="button" onClick={() => setMinutosDia((a) => ({ ...a, [d]: m }))} className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${minutosDia[d] === m ? 'bg-[#5E4359] text-white' : 'bg-white text-outline'}`}>{m / 60}h</button>)}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <span className="block text-xs font-bold text-on-surface">Tamanho padrão do bloco</span>
                <div className="inline-flex gap-1 p-1 bg-surface rounded-2xl border border-[#F0EDF2]">
                  {[50, 60, 90, 120].map((b) => <button key={b} type="button" onClick={() => setBloco(b)} className={`px-3 py-1.5 rounded-xl text-xs font-bold ${bloco === b ? 'bg-[#5E4359] text-white' : 'text-outline'}`}>{formatarMinutos(b)}</button>)}
                </div>
              </div>
              <div className={`rounded-2xl p-3.5 border ${carga.nivel === 'ok' ? 'bg-[#F3FAF7] border-[#CDEAE9]' : 'bg-amber-50 border-amber-200'}`}>
                <p className="text-sm font-bold text-on-surface">Total semanal: <span className="text-[#5E4359]">{formatarMinutos(semana)}</span> ({Math.floor(semana / bloco)} blocos)</p>
                <p className="text-xs text-on-surface-variant">{carga.texto}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="text-xs font-bold text-on-surface">Começo do plano<input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} className="mt-1 w-full bg-surface border border-[#F0EDF2] rounded-xl px-3 py-2 text-sm" /></label>
              <label className="text-xs font-bold text-on-surface">Prova de referência
                <select value={faseProvaId} onChange={(e) => { setFaseProvaId(e.target.value); const f = fasesProva.find((x) => x.id === e.target.value); if (f?.data_fase) setDataProva(f.data_fase); setFases([]); }} className="mt-1 w-full bg-surface border border-[#F0EDF2] rounded-xl px-3 py-2 text-sm">
                  <option value="">Escolher data manual</option>
                  {fasesProva.map((f) => <option key={f.id} value={f.id}>{f.data_fase ? `${formatDate(f.data_fase)} — ` : ''}{f.tipo_fase}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-on-surface">Data da prova<input type="date" value={dataProva} onChange={(e) => { setDataProva(e.target.value); setFases([]); }} className="mt-1 w-full bg-surface border border-[#F0EDF2] rounded-xl px-3 py-2 text-sm" /></label>
            </div>
          </>
        )}

        {passo === 1 && (
          <>
            <h2 className="text-xl font-bold text-on-surface">Método de estudo</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {METODOS.map((m) => (
                <button key={m.valor} type="button" onClick={() => setMetodo(m.valor)} className={`text-left rounded-3xl p-5 space-y-3 relative transition-all ${metodo === m.valor ? 'border-2 border-[#5E4359] bg-[#FCF8FB]' : 'border border-[#F0EDF2] bg-white hover:border-outline-variant'}`}>
                  {m.valor === 'ciclo' && <span className="absolute -top-2.5 right-4 bg-[#5E4359] text-white text-[10px] font-bold px-2 py-0.5 rounded-md">Recomendado</span>}
                  <div className="flex items-center gap-2"><span className={`material-symbols-outlined ${metodo === m.valor ? 'text-[#5E4359]' : 'text-outline'}`}>{m.icone}</span><h3 className="text-base font-bold text-on-surface">{m.titulo}</h3></div>
                  <p className="text-[13px] text-on-surface"><strong className="text-[#1E7E51] text-[11px] uppercase block">Vantagem</strong>{m.vantagem}</p>
                  <p className="text-[13px] text-on-surface-variant"><strong className="text-outline text-[11px] uppercase block">Atenção</strong>{m.atencao}</p>
                </button>
              ))}
            </div>
            {metodo === 'grade' && <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-xl p-3">A grade é montada a partir das horas de cada dia e do tempo de cada matéria: blocos intercalados, de pelo menos 30 min, fixos na semana.</p>}
            {metodo === 'cronograma' && <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-xl p-3">Os tópicos do conteúdo programático são distribuídos nos seus dias de estudo até o fim da fase de aprofundamento; revisão e reta final ficam para revisar.</p>}
          </>
        )}

        {passo === 2 && (
          <>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-on-surface">Matérias e calibração</h2>
              <span className="text-xs font-bold text-[#5E4359] bg-[#EBD8E6] px-3 py-1 rounded-md">{incluidas.length} no ciclo · volta de {formatarMinutos(totalVolta)}</span>
            </div>
            <p className="text-[13px] text-on-surface bg-[#F8F6FA] border border-[#E9E4ED] rounded-2xl p-4">
              <strong className="text-[#5E4359]">Como é calculado:</strong> peso = questões na prova × fator da sua dificuldade (1 = 0,6 · 3 = 1 · 5 = 1,5). Os minutos da volta são divididos por esse peso, com <strong>mínimo de 30 min</strong> para toda matéria — muitos editais eliminam quem zera uma disciplina. Se o edital não informou as questões, preencha; editar os minutos fixa aquele valor.
            </p>
            {materias.length === 0 && <p className="text-sm text-on-surface-variant">Este cargo ainda não tem conteúdo programático. Cadastre as matérias no conteúdo do cargo e volte aqui.</p>}
            <div className="space-y-2">
              <div className="hidden md:grid md:grid-cols-12 px-3 text-[11px] font-bold text-outline uppercase tracking-wider">
                <div className="col-span-4">Matéria</div><div className="col-span-2 text-center">Questões na prova</div><div className="col-span-3 text-center">Sua dificuldade</div><div className="col-span-3 text-right">Por volta</div>
              </div>
              {materias.map((m) => {
                const idx = incluidas.findIndex((x) => x.chave === m.chave);
                const min = idx >= 0 ? distribuicao[idx] : 0;
                return (
                  <div key={m.chave} className={`grid grid-cols-1 md:grid-cols-12 items-center gap-2 p-3 rounded-2xl border ${m.incluir ? (m.tipo === 'discursiva' ? 'bg-[#FAF6FB] border-[#ECDDF0]' : 'bg-surface border-[#F0EDF2]') : 'bg-white border-dashed border-[#E4E2E0] opacity-60'}`}>
                    <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                      <input type="checkbox" checked={m.incluir} onChange={(e) => mudarMateria(m.chave, { incluir: e.target.checked })} className="w-4 h-4 shrink-0" title="Incluir no ciclo" />
                      <span className="text-sm font-bold text-on-surface truncate" title={m.nome}>{m.nome}</span>
                      {m.topicos > 0 && <span className="text-[10px] text-outline shrink-0">{m.topicos} tópicos</span>}
                    </div>
                    <div className="md:col-span-2 flex justify-center">
                      {m.tipo === 'discursiva'
                        ? <span className="text-[11px] font-bold bg-primary-container text-on-primary-container px-2 py-0.5 rounded-md">{m.pontos_prova ?? '—'} pts</span>
                        : <input value={m.questoes_prova ?? ''} onChange={(e) => mudarMateria(m.chave, { questoes_prova: e.target.value ? parseInt(e.target.value.replace(/\D/g, ''), 10) : null })} placeholder="?" className={`w-16 text-center rounded-lg px-2 py-1 text-sm font-bold border ${m.questoes_prova == null ? 'border-amber-300 bg-amber-50' : 'border-[#F0EDF2] bg-white'}`} />}
                    </div>
                    <div className="md:col-span-3 flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" disabled={!m.incluir} onClick={() => mudarMateria(m.chave, { dificuldade: n })} className={`w-7 h-7 rounded-lg text-xs font-bold ${m.dificuldade === n ? 'bg-[#5E4359] text-white' : 'text-outline hover:bg-white'}`}>{n}</button>)}
                    </div>
                    <div className="md:col-span-3 flex items-center justify-end gap-2">
                      {m.incluir && (
                        <>
                          <input value={m.minutos_ajustado ? m.minutos_por_volta : min} onChange={(e) => { const v = parseInt(e.target.value.replace(/\D/g, ''), 10); mudarMateria(m.chave, Number.isFinite(v) && v > 0 ? { minutos_por_volta: v, minutos_ajustado: true } : { minutos_ajustado: false }); }} className={`w-14 text-center rounded-lg px-1 py-1 text-xs font-bold border ${m.minutos_ajustado ? 'border-[#5E4359]' : 'border-[#F0EDF2]'} bg-white`} title="Minutos por volta (editar fixa o valor)" />
                          <span className="text-[11px] text-outline w-24 text-right">min{m.tipo === 'objetiva' && metaQuestoesBloco(min, m.tipo) ? ` · ${metaQuestoesBloco(min, m.tipo)} q/bloco` : m.tipo === 'discursiva' ? ' · redação' : ''}</span>
                          {m.minutos_ajustado && <button type="button" onClick={() => mudarMateria(m.chave, { minutos_ajustado: false })} title="Voltar ao automático" className="material-symbols-outlined text-sm text-outline hover:text-primary">restart_alt</button>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 font-bold text-on-surface">Tamanho de uma volta
                <input value={Math.round(volta / 60 * 10) / 10} onChange={(e) => { const h = parseFloat(e.target.value.replace(',', '.')); setMinutosVolta(Number.isFinite(h) && h > 0 ? Math.round(h * 60) : null); }} className="w-16 text-center rounded-lg px-2 py-1 border border-[#F0EDF2]" /> h
              </label>
              <span className="text-on-surface-variant">Padrão: as horas de uma semana. Com mínimo de 30 min por matéria, a volta fica em {formatarMinutos(totalVolta)}.</span>
            </div>
          </>
        )}

        {passo === 3 && (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-on-surface">Fases, revisões e metas</h2>
              {dataProva && <button type="button" onClick={() => setFases(sugerirFases(dataInicio, dataProva))} className="text-xs font-bold text-secondary hover:underline flex items-center gap-1"><span className="material-symbols-outlined text-sm">auto_fix_high</span> Recalcular fases</button>}
            </div>
            {!dataProva ? <p className="text-sm text-on-surface-variant">Informe a data da prova no passo 1 para calcular as fases.</p> : (
              <>
                <p className="text-xs font-bold text-on-surface">Até a prova: {diasEntre(dataInicio, dataProva)} dias, distribuídos nas fases abaixo (a soma fecha exatamente).</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {fases.map((f, i) => (
                    <div key={i} className="p-3.5 rounded-2xl bg-surface border border-[#F0EDF2] space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <input value={f.nome} onChange={(e) => setFases((a) => a.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} className="text-xs font-bold text-[#5E4359] bg-transparent w-full" />
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#EBD8E6] text-[#5E4359] shrink-0">{diasEntre(f.data_inicio, f.data_fim) + 1} dias</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <input type="date" value={f.data_inicio} onChange={(e) => setFases((a) => a.map((x, j) => (j === i ? { ...x, data_inicio: e.target.value } : x)))} className="text-[11px] rounded-lg border border-[#F0EDF2] px-1 py-0.5" />
                        <input type="date" value={f.data_fim} onChange={(e) => setFases((a) => a.map((x, j) => (j === i ? { ...x, data_fim: e.target.value } : x)))} className="text-[11px] rounded-lg border border-[#F0EDF2] px-1 py-0.5" />
                      </div>
                      <textarea value={f.foco} onChange={(e) => setFases((a) => a.map((x, j) => (j === i ? { ...x, foco: e.target.value } : x)))} rows={2} className="w-full text-[11px] rounded-lg border border-[#F0EDF2] px-2 py-1 resize-none" />
                      <label className="text-[11px] text-outline flex items-center gap-1">Meta de acertos
                        <input value={f.meta_acertos_pct ?? ''} onChange={(e) => setFases((a) => a.map((x, j) => (j === i ? { ...x, meta_acertos_pct: e.target.value ? Math.min(100, parseInt(e.target.value.replace(/\D/g, ''), 10)) : null } : x)))} className="w-10 text-center rounded border border-[#F0EDF2]" />%
                      </label>
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-surface rounded-2xl p-4 border border-[#F0EDF2] space-y-2">
                <span className="block text-xs font-bold text-on-surface">Revisões espaçadas</span>
                {([['r24', 'Revisão de 24h'], ['r7', 'Revisão de 7 dias'], ['r30', 'Revisão de 30 dias']] as const).map(([k, rotulo]) => (
                  <label key={k} className="flex items-center justify-between p-2 rounded-xl bg-white border border-[#F0EDF2] text-xs font-bold text-on-surface cursor-pointer">
                    {rotulo}
                    <input type="checkbox" checked={revisoes[k]} onChange={(e) => setRevisoes((a) => ({ ...a, [k]: e.target.checked }))} className="w-4 h-4" />
                  </label>
                ))}
              </div>
              <div className="bg-surface rounded-2xl p-4 border border-[#F0EDF2] space-y-3">
                <span className="block text-xs font-bold text-on-surface">Meta diária de questões</span>
                <div className="flex items-center gap-3">
                  <input value={metaDia ?? metaSugerida} onChange={(e) => setMetaDia(e.target.value ? parseInt(e.target.value.replace(/\D/g, ''), 10) : null)} className="w-20 px-3 py-2 bg-white border border-[#E4E2E0] rounded-xl text-center font-bold text-lg" />
                  <span className="text-xs text-on-surface-variant">questões/dia · sugestão do seu plano: <strong>{metaSugerida}</strong> (metas dos blocos distribuídas pelos dias)</span>
                </div>
                <div className="bg-[#FAF6FB] border border-[#ECDDF0] rounded-xl p-3 text-[12px] text-on-surface-variant">
                  <strong className="text-[#5E4359]">Projeção:</strong> com {formatarMinutos(semana)} por semana e volta de {formatarMinutos(totalVolta)}, cabem <strong className="text-on-surface">{voltas} voltas completas</strong> até a prova.
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      <footer className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => (passo === 0 ? router.push(`/estudo/${params.id}/cargos/${params.cargoId}`) : irPara(passo - 1))} className="px-4 py-2 rounded-full border border-[#D2C2C7] bg-white text-xs font-bold text-on-surface flex items-center gap-1">
          <span className="material-symbols-outlined text-base">arrow_back</span> {passo === 0 ? 'Voltar ao cargo' : 'Voltar'}
        </button>
        {passo < 3 ? (
          <button type="button" onClick={() => irPara(passo + 1)} disabled={passo === 0 && semana === 0} className="px-5 py-2 rounded-full bg-[#5E4359] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50">Continuar <span className="material-symbols-outlined text-base">arrow_forward</span></button>
        ) : (
          <button type="button" onClick={salvar} disabled={salvando || incluidas.length === 0} className="px-5 py-2 rounded-full bg-[#5E4359] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar plano'} <span className="material-symbols-outlined text-base">check</span></button>
        )}
      </footer>
    </div>
  );
}
