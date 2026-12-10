'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getDisciplinasCurso, salvarDisciplinaCurso, excluirDisciplinaCurso, salvarEtapaConfig,
  getPassosFase, criarPassosFase, atualizarPassoFase, excluirPassoFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { useEtapaBase, CARATER_OPCOES, rotuloCarater, texto, numero, CARD_ETAPA } from '@/components/estudo/etapa/useEtapaBase';
import { TrilhaEtapa } from '@/components/estudo/etapa/TrilhaEtapa';
import { ModalCampos } from '@/components/estudo/etapa/ModalCampos';
import { formatDate, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';
import type { DisciplinaCurso, EtapaConfig, PassoFase } from '@/types/estudo';

/** Curso de Formação — deixa de ser protótipo (redesenho do Stitch em
 *  28/set/2026). Disciplinas por módulo com carga horária,
 *  frequência, nota e situação (estudo_fase_disciplina_curso); médias
 *  ponderadas pela carga horária; próximas avaliações
 *  (estudo_fase_passo com data); estágio, plantões, conceito e regras
 *  (estudo_fase_etapa_config.textos). */

const CORES_MOD = [
  { tag: 'bg-primary-container text-on-primary-container', icone: 'text-primary' },
  { tag: 'bg-secondary-container text-on-secondary-container', icone: 'text-secondary' },
  { tag: 'bg-tertiary-container text-on-tertiary-container', icone: 'text-tertiary' },
];
const BORDAS = ['border-primary', 'border-secondary', 'border-tertiary'];
const SEM_MODULO = 'Disciplinas';

const fmt = (v: number | null | undefined, casas = 1) => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: 2 }));
const parseNum = (t: string) => { const v = parseFloat((t || '').replace(',', '.').replace('%', '')); return Number.isFinite(v) ? v : null; };

function iconeDisciplina(nome: string): string {
  const n = nome.toLowerCase();
  if (n.includes('direito') || n.includes('legisla') || n.includes('penal')) return 'gavel';
  if (n.includes('tiro') || n.includes('armamento')) return 'adjust';
  if (n.includes('abordagem') || n.includes('patrulh') || n.includes('operac')) return 'local_police';
  if (n.includes('humanos')) return 'diversity_3';
  if (n.includes('crise') || n.includes('psicolog')) return 'psychology';
  if (n.includes('físic') || n.includes('fisic') || n.includes('defesa')) return 'fitness_center';
  if (n.includes('ordem') || n.includes('hierarq') || n.includes('disciplina')) return 'shield';
  return 'menu_book';
}

function mediaPonderada(itens: { valor: number | null; peso: number | null }[]): number | null {
  const v = itens.filter((i) => i.valor != null);
  if (v.length === 0) return null;
  const somaPesos = v.reduce((s, i) => s + (i.peso || 1), 0);
  return v.reduce((s, i) => s + i.valor! * (i.peso || 1), 0) / somaPesos;
}

export default function CursoFormacaoPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const { fase, cargo, concurso, posicao, config, setConfig, loading } = useEtapaBase(params);
  const [disciplinas, setDisciplinas] = useState<DisciplinaCurso[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<PassoFase[]>([]);
  const [modal, setModal] = useState<'regras' | 'disciplina' | 'avaliacao' | 'estagio' | null>(null);
  const [discEdit, setDiscEdit] = useState<DisciplinaCurso | null>(null);
  const [moduloNovo, setModuloNovo] = useState('');
  const [avEdit, setAvEdit] = useState<PassoFase | null>(null);
  const gradeRef = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const [d, a] = await Promise.all([getDisciplinasCurso(params.faseId), getPassosFase(params.faseId)]);
    setDisciplinas(d);
    setAvaliacoes(a);
  }, [params.faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading || !fase) return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;

  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');
  const modulos: string[] = [];
  for (const d of disciplinas) { const m = d.modulo || SEM_MODULO; if (!modulos.includes(m)) modulos.push(m); }

  const freq = mediaPonderada(disciplinas.map((d) => ({ valor: d.frequencia, peso: d.carga_horaria })));
  const media = mediaPonderada(disciplinas.map((d) => ({ valor: d.nota, peso: d.carga_horaria })));
  const freqMin = numero(config, 'freq_min');
  const notaMin = numero(config, 'nota_min');
  const notaMax = numero(config, 'nota_max') || 10;
  const estagioMeta = numero(config, 'estagio_meta_h');
  const estagioFeito = numero(config, 'estagio_feito_h');
  const hoje = hojeISOLocal();
  const proximas = avaliacoes.filter((a) => !a.concluido_em && a.data_limite && a.data_limite >= hoje).sort((a, b) => a.data_limite!.localeCompare(b.data_limite!));
  const semData = avaliacoes.filter((a) => !a.concluido_em && !a.data_limite);

  const freqRot = freq == null ? null : freqMin != null ? (freq >= freqMin ? (freq >= freqMin + 10 ? 'Excelente' : 'Regular') : 'Abaixo do mínimo') : null;

  async function salvarRegras(v: Record<string, string>, arquivos: Record<string, File | null>) {
    const url = arquivos.regulamento ? await uploadEstudoArquivo(arquivos.regulamento, 'editais') : config?.modelo_url || null;
    setConfig(await salvarEtapaConfig(params.faseId, {
      carater: (v.carater || null) as EtapaConfig['carater'],
      aviso_edital: v.descricao.trim() || null,
      modelo_url: url,
      textos: {
        ...(config?.textos || {}),
        instituicao: v.instituicao.trim() || null, duracao: v.duracao.trim() || null,
        freq_min: v.freq_min.trim() || null, nota_min: v.nota_min.trim() || null, nota_max: v.nota_max.trim() || null,
        periodo_atual: v.periodo_atual.trim() || null, posto: v.posto.trim() || null, conceito: v.conceito.trim() || null, sancoes: v.sancoes.trim() || null,
      },
    }));
    setModal(null);
  }

  async function salvarEstagio(v: Record<string, string>) {
    setConfig(await salvarEtapaConfig(params.faseId, {
      textos: { ...(config?.textos || {}), estagio_meta_h: v.meta.trim() || null, estagio_feito_h: v.feito.trim() || null, plantoes_feitos: v.pf.trim() || null, plantoes_pendentes: v.pp.trim() || null },
    }));
    setModal(null);
  }

  async function salvarDisc(v: Record<string, string>) {
    if (!v.nome.trim()) return;
    await salvarDisciplinaCurso({
      id: discEdit?.id, fase_id: params.faseId, nome: v.nome.trim(), modulo: v.modulo.trim() || null,
      carga_horaria: parseNum(v.carga), professor: v.professor.trim() || null,
      frequencia: parseNum(v.frequencia), nota: parseNum(v.nota),
      status: (v.status || 'nao_iniciada') as DisciplinaCurso['status'],
      ordem: discEdit?.ordem ?? disciplinas.length + 1,
    });
    setModal(null);
    setDiscEdit(null);
    await carregar();
  }

  async function excluirDisc() {
    if (!discEdit || !confirm(`Excluir "${discEdit.nome}"?`)) return;
    await excluirDisciplinaCurso(discEdit.id);
    setModal(null);
    setDiscEdit(null);
    await carregar();
  }

  async function salvarAv(v: Record<string, string>) {
    if (!v.texto.trim()) return;
    if (avEdit) await atualizarPassoFase(avEdit.id, { texto: v.texto.trim(), descricao: v.descricao.trim() || null, data_limite: v.data || null });
    else await criarPassosFase(params.faseId, [{ texto: v.texto.trim(), descricao: v.descricao.trim() || null, data_limite: v.data || null }]);
    setModal(null);
    setAvEdit(null);
    await carregar();
  }

  async function excluirAv() {
    if (!avEdit || !confirm(`Excluir "${avEdit.texto}"?`)) return;
    await excluirPassoFase(avEdit.id);
    setModal(null);
    setAvEdit(null);
    await carregar();
  }

  async function concluirAv(a: PassoFase) {
    await atualizarPassoFase(a.id, { concluido_em: hojeISOLocal() });
    await carregar();
  }

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-8">
      <TrilhaEtapa concursoId={params.id} cargoId={params.cargoId} concursoNome={concurso?.nome} cargoNome={cargo?.nome_cargo} rotuloFase={`${posicao ? `Fase ${posicao}: ` : 'Fase: '}${nomeFase}`}>
        <button type="button" onClick={() => gradeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="tactile-bounce inline-flex items-center gap-2 text-label-sm font-label-sm text-secondary bg-secondary-fixed/50 hover:bg-secondary-fixed px-4 py-2 rounded-full font-bold border border-secondary-fixed-dim/40">
          <span className="material-symbols-outlined text-base">menu_book</span> Grade Curricular Completa
        </button>
        {config?.modelo_url ? (
          <a href={config.modelo_url} target="_blank" rel="noreferrer" className="tactile-bounce inline-flex items-center gap-2 text-label-sm font-label-sm text-primary bg-primary-fixed/50 hover:bg-primary-fixed px-4 py-2 rounded-full font-bold border border-primary-fixed-dim/40">
            <span className="material-symbols-outlined text-base">download</span> Baixar Regulamento do Curso
          </a>
        ) : (
          <button type="button" onClick={() => setModal('regras')} className="tactile-bounce inline-flex items-center gap-2 text-label-sm font-label-sm text-primary bg-primary-fixed/50 px-4 py-2 rounded-full font-bold border border-primary-fixed-dim/40">
            <span className="material-symbols-outlined text-base">upload</span> Enviar regulamento
          </button>
        )}
      </TrilhaEtapa>

      {/* Hero */}
      <section className={`${CARD_ETAPA} p-6 md:p-8 relative overflow-hidden`}>
        <div className="absolute -right-20 -top-20 w-80 h-80 bg-primary-container/25 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-72 h-72 bg-secondary-container/30 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-surface-container-high">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed text-label-sm font-label-sm mb-2 shadow-sm">
                <span className="material-symbols-outlined text-sm">shield</span> {texto(config, 'instituicao') || 'Instituição não informada'}
              </div>
              <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface tracking-tight leading-tight">{nomeFase}</h1>
              <button type="button" onClick={() => setModal('regras')} className="text-xs font-bold text-primary hover:underline flex items-center gap-1"><span className="material-symbols-outlined text-sm">edit</span> Editar regras e situação</button>
            </div>
            <span className="self-start lg:self-center inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary-fixed text-on-secondary-fixed text-label-sm font-label-sm border border-secondary-fixed-dim">
              <span className="w-2 h-2 rounded-full bg-secondary animate-pulse" />
              {rotuloCarater(config?.carater) || 'Caráter não informado'}{texto(config, 'duracao') ? ` (Duração: ${texto(config, 'duracao')})` : ''}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3">
                <span className="text-label-sm font-label-sm text-on-surface-variant">Frequência Global</span>
                <span className="w-8 h-8 rounded-full bg-secondary-fixed text-secondary flex items-center justify-center"><span className="material-symbols-outlined text-lg">fact_check</span></span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className={`text-headline-lg font-headline-lg font-bold ${freqRot === 'Abaixo do mínimo' ? 'text-error' : 'text-secondary'}`}>{freq != null ? `${Math.round(freq)}%` : '—'}</span>
                {freqRot && <span className="text-label-sm font-label-sm text-secondary font-bold">{freqRot}</span>}
              </div>
              <p className="text-label-sm font-label-sm text-on-surface-variant mt-2">{freqMin != null ? `Mínimo exigido: ${fmt(freqMin, 0)}%` : 'Informe o mínimo nas regras'}</p>
              <div className="w-full bg-surface-container-highest rounded-full h-2 mt-3 overflow-hidden"><div className="bg-secondary h-2 rounded-full" style={{ width: `${Math.min(100, freq || 0)}%` }} /></div>
            </div>
            <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3">
                <span className="text-label-sm font-label-sm text-on-surface-variant">Média Ponderada Atual</span>
                <span className="w-8 h-8 rounded-full bg-primary-fixed text-primary flex items-center justify-center"><span className="material-symbols-outlined text-lg">military_tech</span></span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className={`text-headline-lg font-headline-lg font-bold ${media != null && notaMin != null && media < notaMin ? 'text-error' : 'text-primary'}`}>{fmt(media, 2)}</span>
                <span className="text-sm text-on-surface-variant">/ {fmt(notaMax)}</span>
              </div>
              <p className="text-label-sm font-label-sm text-on-surface-variant mt-2">{notaMin != null ? `Nota mínima: ${fmt(notaMin)}` : 'Ponderada pela carga horária'}</p>
              <div className="w-full bg-surface-container-highest rounded-full h-2 mt-3 overflow-hidden"><div className="bg-primary h-2 rounded-full" style={{ width: `${media != null ? Math.min(100, (media / notaMax) * 100) : 0}%` }} /></div>
            </div>
            <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3">
                <span className="text-label-sm font-label-sm text-on-surface-variant">Período Atual</span>
                <span className="w-8 h-8 rounded-full bg-tertiary-fixed text-tertiary flex items-center justify-center"><span className="material-symbols-outlined text-lg">calendar_month</span></span>
              </div>
              <div className="text-headline-md font-headline-md font-bold text-tertiary leading-snug">{texto(config, 'periodo_atual') || '—'}</div>
              {texto(config, 'posto') && <p className="text-label-sm font-label-sm text-on-surface-variant mt-1">Posto: <span className="font-bold text-on-surface">{texto(config, 'posto')}</span></p>}
              <div className="mt-3 text-xs text-tertiary font-bold">{disciplinas.filter((d) => d.status === 'concluida').length} de {disciplinas.length} disciplinas concluídas</div>
            </div>
            <div className="bg-surface-container-low rounded-[1.5rem] p-5 border border-outline-variant/20">
              <div className="flex items-center justify-between mb-3">
                <span className="text-label-sm font-label-sm text-on-surface-variant">Status de Conceito</span>
                <span className="w-8 h-8 rounded-full bg-secondary-fixed text-secondary flex items-center justify-center"><span className="material-symbols-outlined text-lg">verified</span></span>
              </div>
              <div className="text-headline-md font-headline-md font-bold text-secondary">{texto(config, 'conceito') || '—'}</div>
              {texto(config, 'sancoes') && <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 bg-surface-container-lowest rounded-full text-xs font-bold text-secondary border border-secondary-fixed">{texto(config, 'sancoes')}</div>}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div ref={gradeRef} className="lg:col-span-8 space-y-6 scroll-mt-28">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-primary-fixed text-primary flex items-center justify-center"><span className="material-symbols-outlined text-base">library_books</span></span>
              <h2 className="text-headline-md font-headline-md font-bold text-on-surface">Grade Curricular &amp; Rendimento por Módulo</h2>
            </div>
            <button type="button" onClick={() => { setDiscEdit(null); setModuloNovo(''); setModal('disciplina'); }} className="px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">+ Disciplina</button>
          </div>
          {modulos.length === 0 && <div className={`${CARD_ETAPA} p-8 text-center text-sm text-on-surface-variant`}>Nenhuma disciplina cadastrada. Adicione a grade do curso por módulo, com carga horária, frequência e nota.</div>}
          {modulos.map((m, mi) => {
            const ds = disciplinas.filter((d) => (d.modulo || SEM_MODULO) === m);
            const conc = ds.filter((d) => d.status === 'concluida').length;
            const andamento = ds.some((d) => d.status === 'em_andamento');
            const cor = CORES_MOD[mi % 3];
            const status = conc === ds.length ? 'Módulo concluído (100%)' : andamento ? `Em andamento (${Math.round((conc / ds.length) * 100)}%)` : conc > 0 ? `${Math.round((conc / ds.length) * 100)}% concluído` : 'Não iniciado';
            return (
              <div key={m} className={`${CARD_ETAPA} p-6 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-surface-container-high">
                  <div className="flex items-center gap-3">
                    <span className={`px-3 py-1 rounded-full text-label-sm font-label-sm font-bold ${cor.tag}`}>Módulo {mi + 1}</span>
                    <h3 className="text-body-lg font-bold text-on-surface">{m}</h3>
                  </div>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${conc === ds.length ? 'text-secondary bg-secondary-fixed/50' : 'text-primary bg-primary-fixed/40'}`}>{status}</span>
                </div>
                <div className="space-y-3">
                  {ds.map((d) => (
                    <button key={d.id} type="button" onClick={() => { setDiscEdit(d); setModal('disciplina'); }} className={`w-full text-left flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors gap-3 ${d.status === 'em_andamento' ? 'border border-dashed border-secondary/40' : ''}`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-8 h-8 rounded-full bg-surface-container-lowest flex items-center justify-center shrink-0 ${cor.icone}`}><span className="material-symbols-outlined text-base">{iconeDisciplina(d.nome)}</span></div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-on-surface text-sm">{d.nome}</h4>
                          <span className="text-xs text-on-surface-variant">{[d.carga_horaria != null ? `Carga horária: ${fmt(d.carga_horaria, 0)}h` : null, d.professor].filter(Boolean).join(' • ') || '—'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 self-end sm:self-center">
                        {d.status === 'em_andamento' && d.nota == null ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-secondary bg-secondary-fixed px-3 py-1 rounded-full"><span className="w-1.5 h-1.5 rounded-full bg-secondary animate-ping" /> Em andamento</span>
                        ) : (
                          <>
                            {d.frequencia != null && (
                              <div className="text-right">
                                <div className="text-xs text-on-surface-variant">Frequência</div>
                                <span className={`font-bold text-sm ${freqMin != null && d.frequencia < freqMin ? 'text-error' : 'text-secondary'}`}>{fmt(d.frequencia, 0)}%</span>
                              </div>
                            )}
                            <div className="text-right min-w-[70px]">
                              <div className="text-xs text-on-surface-variant">Nota Final</div>
                              <span className={`font-bold px-2.5 py-0.5 rounded-full text-sm ${d.nota != null && notaMin != null && d.nota < notaMin ? 'text-error bg-error-container' : 'text-primary bg-primary-fixed/50'}`}>{fmt(d.nota)}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </button>
                  ))}
                  <button type="button" onClick={() => { setDiscEdit(null); setModuloNovo(m === SEM_MODULO ? '' : m); setModal('disciplina'); }} className="w-full p-2.5 rounded-2xl border border-dashed border-outline-variant text-xs font-bold text-on-surface-variant hover:text-primary">+ Disciplina neste módulo</button>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className={`${CARD_ETAPA} p-6 space-y-4`}>
            <div className="flex items-center justify-between pb-2 border-b border-surface-container-high">
              <h3 className="text-body-lg font-bold text-on-surface flex items-center gap-2"><span className="material-symbols-outlined text-primary text-xl">event</span> Quadro de Avaliações Próximas</h3>
              <button type="button" onClick={() => { setAvEdit(null); setModal('avaliacao'); }} className="text-xs font-bold text-primary hover:underline">+ Nova</button>
            </div>
            {proximas.length === 0 && semData.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Nenhuma avaliação agendada.</p>
            ) : (
              <div className="space-y-3">
                {[...proximas, ...semData].map((a, i) => {
                  const d = a.data_limite ? diasEntreHojeE(a.data_limite) : null;
                  return (
                    <div key={a.id} className={`p-3.5 rounded-2xl bg-surface-container-low border-l-4 ${BORDAS[i % 3]} flex items-start justify-between gap-3`}>
                      <button type="button" onClick={() => { setAvEdit(a); setModal('avaliacao'); }} className="text-left min-w-0">
                        <h4 className="font-bold text-sm text-on-surface">{a.texto}</h4>
                        {a.descricao && <p className="text-xs text-on-surface-variant mt-0.5">{a.descricao}</p>}
                      </button>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="px-2.5 py-1 bg-primary-container text-on-primary-container rounded-full text-xs font-bold whitespace-nowrap">{d == null ? 'sem data' : d === 0 ? 'hoje' : `em ${d} ${d === 1 ? 'dia' : 'dias'}`}</span>
                        <button type="button" onClick={() => concluirAv(a)} className="text-[11px] font-bold text-secondary hover:underline">Marcar feita</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className={`${CARD_ETAPA} p-6 space-y-4`}>
            <div className="flex items-center justify-between pb-2 border-b border-surface-container-high">
              <h3 className="text-body-lg font-bold text-on-surface flex items-center gap-2"><span className="material-symbols-outlined text-secondary text-xl">schedule</span> Estágio &amp; Plantões</h3>
              <button type="button" onClick={() => setModal('estagio')} className="text-xs font-bold text-primary hover:underline">Editar</button>
            </div>
            <div className="bg-secondary-fixed/30 rounded-2xl p-4 border border-secondary-fixed">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-on-surface-variant uppercase">Estágio Supervisionado</span>
                {estagioMeta != null && <span className="text-xs font-bold text-secondary bg-surface-container-lowest px-2 py-0.5 rounded-full">Meta: {fmt(estagioMeta, 0)}h</span>}
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-headline-lg font-headline-lg font-bold text-secondary">{estagioFeito != null ? fmt(estagioFeito, 0) : '—'}</span>
                <span className="text-body-md text-on-surface font-semibold">horas cumpridas</span>
              </div>
              {estagioMeta != null && estagioFeito != null && (
                <>
                  <div className="w-full bg-surface-container-highest rounded-full h-2.5 mt-3 overflow-hidden"><div className="bg-secondary h-2.5 rounded-full" style={{ width: `${Math.min(100, (estagioFeito / estagioMeta) * 100)}%` }} /></div>
                  <p className="text-xs text-on-secondary-container mt-2">{Math.round((estagioFeito / estagioMeta) * 100)}% do estágio obrigatório concluído</p>
                </>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="bg-surface-container-low p-3 rounded-2xl text-center"><span className="text-xs text-on-surface-variant block">Plantões Feitos</span><span className="text-headline-md font-headline-md font-bold text-on-surface">{texto(config, 'plantoes_feitos') || '—'}</span></div>
              <div className="bg-surface-container-low p-3 rounded-2xl text-center"><span className="text-xs text-on-surface-variant block">Plantões Pendentes</span><span className="text-headline-md font-headline-md font-bold text-primary">{texto(config, 'plantoes_pendentes') || '—'}</span></div>
            </div>
          </div>

          <div className="bg-primary-fixed/30 rounded-[2rem] border border-primary-fixed-dim/60 p-5">
            <div className="flex items-start gap-4">
              <div className="shrink-0 w-12 h-12 rounded-full bg-surface-container-lowest border-2 border-primary-fixed flex items-center justify-center text-primary"><span className="material-symbols-outlined">tips_and_updates</span></div>
              <div className="space-y-1">
                <span className="font-bold text-sm text-primary">Dica</span>
                <p className="text-xs leading-relaxed text-on-primary-fixed-variant">
                  {freqMin != null && freq != null && freq < freqMin + 5 ? `Sua frequência está perto do mínimo de ${fmt(freqMin, 0)}% — faltas agora pesam na aprovação.` : 'No curso de formação, frequência, conduta e notas costumam compor a classificação final — ela pode definir a escolha de lotação.'}
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {modal === 'regras' && (
        <ModalCampos titulo={`Regras e situação — ${nomeFase}`} onFechar={() => setModal(null)} onSalvar={salvarRegras}
          inicial={{ carater: config?.carater || '', descricao: config?.aviso_edital || '', instituicao: texto(config, 'instituicao'), duracao: texto(config, 'duracao'), freq_min: texto(config, 'freq_min'), nota_min: texto(config, 'nota_min'), nota_max: texto(config, 'nota_max'), periodo_atual: texto(config, 'periodo_atual'), posto: texto(config, 'posto'), conceito: texto(config, 'conceito'), sancoes: texto(config, 'sancoes') }}
          campos={[
            { chave: 'carater', rotulo: 'Caráter', tipo: 'select', opcoes: CARATER_OPCOES },
            { chave: 'instituicao', rotulo: 'Instituição / academia', metade: true },
            { chave: 'duracao', rotulo: 'Duração', metade: true, placeholder: 'Ex: 2 anos' },
            { chave: 'freq_min', rotulo: 'Frequência mínima (%)', tipo: 'number', metade: true },
            { chave: 'nota_min', rotulo: 'Nota mínima', tipo: 'number', metade: true },
            { chave: 'nota_max', rotulo: 'Nota máxima', tipo: 'number', metade: true, placeholder: '10' },
            { chave: 'periodo_atual', rotulo: 'Período atual', metade: true, placeholder: 'Ex: 1º ano / 2º ciclo' },
            { chave: 'posto', rotulo: 'Posto / situação', metade: true },
            { chave: 'conceito', rotulo: 'Conceito atual', metade: true },
            { chave: 'sancoes', rotulo: 'Sanções disciplinares', placeholder: 'Ex: Sem sanções' },
            { chave: 'descricao', rotulo: 'Descrição do curso no edital', tipo: 'textarea' },
            { chave: 'regulamento', rotulo: 'Regulamento (arquivo)', tipo: 'file' },
          ]} />
      )}
      {modal === 'estagio' && (
        <ModalCampos titulo="Estágio e plantões" onFechar={() => setModal(null)} onSalvar={salvarEstagio}
          inicial={{ meta: texto(config, 'estagio_meta_h'), feito: texto(config, 'estagio_feito_h'), pf: texto(config, 'plantoes_feitos'), pp: texto(config, 'plantoes_pendentes') }}
          campos={[
            { chave: 'meta', rotulo: 'Meta de estágio (horas)', tipo: 'number', metade: true },
            { chave: 'feito', rotulo: 'Horas cumpridas', tipo: 'number', metade: true },
            { chave: 'pf', rotulo: 'Plantões feitos', tipo: 'number', metade: true },
            { chave: 'pp', rotulo: 'Plantões pendentes', tipo: 'number', metade: true },
          ]} />
      )}
      {modal === 'disciplina' && (
        <ModalCampos titulo={discEdit ? 'Editar disciplina' : 'Nova disciplina'} onFechar={() => { setModal(null); setDiscEdit(null); }} onSalvar={salvarDisc} onExcluir={discEdit ? excluirDisc : undefined}
          inicial={{ nome: discEdit?.nome || '', modulo: discEdit?.modulo || moduloNovo, carga: discEdit?.carga_horaria != null ? String(discEdit.carga_horaria) : '', professor: discEdit?.professor || '', frequencia: discEdit?.frequencia != null ? String(discEdit.frequencia) : '', nota: discEdit?.nota != null ? String(discEdit.nota).replace('.', ',') : '', status: discEdit?.status || 'nao_iniciada' }}
          campos={[
            { chave: 'nome', rotulo: 'Disciplina' },
            { chave: 'modulo', rotulo: 'Módulo', metade: true, placeholder: 'Ex: Doutrina e Fundamentos' },
            { chave: 'carga', rotulo: 'Carga horária (h)', tipo: 'number', metade: true },
            { chave: 'professor', rotulo: 'Professor / local', metade: true },
            { chave: 'status', rotulo: 'Situação', tipo: 'select', metade: true, opcoes: [{ valor: 'nao_iniciada', rotulo: 'Não iniciada' }, { valor: 'em_andamento', rotulo: 'Em andamento' }, { valor: 'concluida', rotulo: 'Concluída' }] },
            { chave: 'frequencia', rotulo: 'Frequência (%)', tipo: 'number', metade: true },
            { chave: 'nota', rotulo: 'Nota final', tipo: 'number', metade: true },
          ]} />
      )}
      {modal === 'avaliacao' && (
        <ModalCampos titulo={avEdit ? 'Editar avaliação' : 'Nova avaliação'} onFechar={() => { setModal(null); setAvEdit(null); }} onSalvar={salvarAv} onExcluir={avEdit ? excluirAv : undefined}
          inicial={{ texto: avEdit?.texto || '', descricao: avEdit?.descricao || '', data: avEdit?.data_limite || '' }}
          campos={[
            { chave: 'texto', rotulo: 'Avaliação', placeholder: 'Ex: Prova prática de tiro' },
            { chave: 'descricao', rotulo: 'Local / detalhe', placeholder: 'Ex: Estande da academia' },
            { chave: 'data', rotulo: 'Data', tipo: 'date', metade: true },
          ]} />
      )}
    </div>
  );
}
