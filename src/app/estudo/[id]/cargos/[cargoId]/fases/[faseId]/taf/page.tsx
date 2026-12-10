'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, getFases,
  getCriteriosAvaliacao, createCriterioAvaliacao, updateCriterioAvaliacao, deleteCriterioAvaliacao,
  getUltimosRegistrosPorCriterio, createRegistroCriterio, getRegistrosCriterio,
  getTafConfig, salvarTafConfig,
} from '@/lib/supabase/estudo';
import type { Fase, Cargo, Concurso, CriterioAvaliacao, RegistroCriterio, TafConfig, GeneroModalidade } from '@/types/estudo';
import { formatDate, hojeISOLocal, diasEntreHojeE, somarDiasISO } from '@/lib/utils/format';

/** Configurar TAF — redesenho do Stitch em 28/set/2026.
 *  Tudo o que aparece vem do banco: modalidades e índices do edital
 *  (estudo_fase_criterio), "Meu Treino" = último simulado registrado
 *  (estudo_fase_criterio_registro) e as regras gerais da fase —
 *  caráter, vestimenta e atestado — em estudo_fase_taf_config.
 *  */

const CARD = 'border border-[#efe5ea] shadow-[0_16px_36px_-10px_rgba(235,185,206,0.22)]';
const CARD_MINT = 'border border-[#d9ebeb] shadow-[0_16px_36px_-10px_rgba(175,204,207,0.25)]';
const INPUT = 'w-full bg-surface-container-low border-0 rounded-full px-4 py-2.5 text-sm text-on-surface focus:ring-2 focus:ring-secondary-fixed focus:bg-surface-container-lowest transition-all placeholder:text-outline-variant';

const CORES_ICONE = [
  'bg-primary-container text-primary',
  'bg-secondary-container text-secondary',
  'bg-tertiary-container text-tertiary',
  'bg-secondary-fixed text-on-secondary-fixed',
];

const CARATER_LABEL: Record<NonNullable<TafConfig['carater']>, { curto: string; texto: string }> = {
  eliminatorio: { curto: 'Fase Eliminatória', texto: 'Caráter exclusivamente eliminatório (Apto ou Inapto).' },
  classificatorio: { curto: 'Fase Classificatória', texto: 'Caráter classificatório — a pontuação depende do desempenho em cada teste.' },
  eliminatorio_classificatorio: { curto: 'Eliminatória e Classificatória', texto: 'Caráter eliminatório e classificatório — é preciso atingir o mínimo e a pontuação conta na classificação.' },
};

/** Ícone escolhido pelo nome da modalidade (o formulário do Stitch não
 *  tem campo de ícone). */
function iconePorNome(nome: string): string {
  const n = nome.toLowerCase();
  if (n.includes('barra')) return 'sports_gymnastics';
  if (n.includes('corrida') || n.includes('cooper') || n.includes('metros rasos') || n.includes('shuttle') || n.includes('vai e vem')) return 'directions_run';
  if (n.includes('abdominal')) return 'self_improvement';
  if (n.includes('nata') || n.includes('nado') || n.includes('piscina')) return 'pool';
  if (n.includes('tiro')) return 'my_location';
  if (n.includes('salto')) return 'sprint';
  if (n.includes('flex')) return 'fitness_center';
  return 'sports_score';
}

function nomeDaFase(fase: Fase | null): string {
  const t = (fase?.tipo_fase || '').replace(/_/g, ' ').trim();
  if (!t || t.toLowerCase() === 'taf') return 'Teste de Aptidão Física (TAF)';
  return t;
}

export default function TafPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<number | null>(null);
  const [criterios, setCriterios] = useState<CriterioAvaliacao[]>([]);
  const [ultimos, setUltimos] = useState<Record<string, RegistroCriterio>>({});
  const [config, setConfig] = useState<TafConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);

  // Formulário lateral (novo ou edição)
  const formRef = useRef<HTMLDivElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [genero, setGenero] = useState<GeneroModalidade>('ambos');
  const [indiceMasc, setIndiceMasc] = useState('');
  const [indiceFem, setIndiceFem] = useState('');
  const [tempoLimite, setTempoLimite] = useState('');
  const [tentativas, setTentativas] = useState('');
  const [regra, setRegra] = useState('');

  // Regras gerais do TAF (valem para todas as modalidades)
  const [carater, setCarater] = useState<TafConfig['carater']>(null);
  const [vestimenta, setVestimenta] = useState('');
  const [atestado, setAtestado] = useState('');
  const [editandoAtestado, setEditandoAtestado] = useState(false);
  const [salvandoGeral, setSalvandoGeral] = useState(false);

  // Registrar simulado / histórico
  const [modalSimulado, setModalSimulado] = useState<CriterioAvaliacao | null>(null);
  const [dataSimulado, setDataSimulado] = useState(hojeISOLocal());
  const [resultado, setResultado] = useState('');
  const [atingiu, setAtingiu] = useState(true);
  const [observacoes, setObservacoes] = useState('');
  const [historico, setHistorico] = useState<{ criterio: CriterioAvaliacao; registros: RegistroCriterio[] } | null>(null);

  const carregarModalidades = useCallback(async () => {
    const [cs, us] = await Promise.all([getCriteriosAvaliacao(params.faseId), getUltimosRegistrosPorCriterio(params.faseId)]);
    setCriterios(cs);
    setUltimos(us);
  }, [params.faseId]);

  useEffect(() => {
    async function carregar() {
      const [f, cg, cfg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId), getTafConfig(params.faseId)]);
      setFase(f);
      setCargo(cg);
      setConfig(cfg);
      setCarater(cfg?.carater || null);
      setVestimenta(cfg?.vestimenta || '');
      setAtestado(cfg?.atestado || '');
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (f) {
        const todas = await getFases(params.cargoId);
        const mesmas = todas.filter((x) => x.categoria === f.categoria);
        const i = mesmas.findIndex((x) => x.id === f.id);
        setPosicao(i >= 0 ? i + 1 : null);
      }
      await carregarModalidades();
      setLoading(false);
    }
    carregar();
  }, [params.faseId, params.cargoId, carregarModalidades]);

  function limparForm() {
    setEditandoId(null); setNome(''); setDescricao(''); setGenero('ambos');
    setIndiceMasc(''); setIndiceFem(''); setTempoLimite(''); setTentativas(''); setRegra('');
  }

  function focarForm() {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => nomeRef.current?.focus(), 300);
  }

  function novaModalidade() {
    limparForm();
    focarForm();
  }

  function editar(c: CriterioAvaliacao) {
    setEditandoId(c.id);
    setNome(c.nome);
    setDescricao(c.descricao || '');
    setGenero(c.genero || (c.indice_masculino && !c.indice_feminino ? 'masculino' : !c.indice_masculino && c.indice_feminino ? 'feminino' : 'ambos'));
    setIndiceMasc(c.indice_masculino || '');
    setIndiceFem(c.indice_feminino || '');
    setTempoLimite(c.tempo_limite || '');
    setTentativas(c.tentativas || '');
    setRegra(c.regra || '');
    focarForm();
  }

  async function salvarModalidade() {
    if (!nome.trim()) return;
    setSalvando(true);
    try {
      const dados = {
        nome: nome.trim(),
        descricao: descricao.trim() || null,
        regra: regra.trim() || null,
        genero,
        indice_masculino: genero === 'feminino' ? null : (indiceMasc.trim() || null),
        indice_feminino: genero === 'masculino' ? null : (indiceFem.trim() || null),
        tempo_limite: tempoLimite.trim() || null,
        tentativas: tentativas.trim() || null,
      };
      if (editandoId) {
        const atual = criterios.find((c) => c.id === editandoId);
        await updateCriterioAvaliacao(editandoId, { ...dados, icone: atual?.icone || iconePorNome(dados.nome) });
      } else {
        await createCriterioAvaliacao({ fase_id: params.faseId, ...dados, icone: iconePorNome(dados.nome) });
      }
      limparForm();
      await carregarModalidades();
    } catch (err) {
      console.error('Erro ao salvar modalidade:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(c: CriterioAvaliacao) {
    if (!confirm(`Excluir "${c.nome}"? Os simulados registrados dessa modalidade também somem.`)) return;
    if (await deleteCriterioAvaliacao(c.id)) {
      if (editandoId === c.id) limparForm();
      await carregarModalidades();
    } else {
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  const geralAlterado = (carater || null) !== (config?.carater || null)
    || vestimenta.trim() !== (config?.vestimenta || '')
    || atestado.trim() !== (config?.atestado || '');

  async function salvarGeral() {
    setSalvandoGeral(true);
    try {
      const cfg = await salvarTafConfig(params.faseId, { carater, vestimenta: vestimenta.trim() || null, atestado: atestado.trim() || null });
      setConfig(cfg);
      setEditandoAtestado(false);
    } catch (err) {
      console.error('Erro ao salvar regras gerais do TAF:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoGeral(false);
    }
  }

  function abrirSimulado(c: CriterioAvaliacao) {
    setModalSimulado(c);
    setDataSimulado(hojeISOLocal());
    setResultado('');
    setAtingiu(true);
    setObservacoes('');
  }

  async function salvarSimulado() {
    if (!modalSimulado || !resultado.trim()) return;
    setSalvando(true);
    try {
      await createRegistroCriterio({
        criterio_id: modalSimulado.id,
        data_simulado: dataSimulado,
        resultado_obtido: resultado.trim(),
        atingiu_indice: atingiu,
        observacoes: observacoes.trim() || null,
      });
      setModalSimulado(null);
      await carregarModalidades();
    } catch (err) {
      console.error('Erro ao registrar simulado:', err);
      alert('Não deu pra registrar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function abrirHistorico(c: CriterioAvaliacao) {
    setHistorico({ criterio: c, registros: await getRegistrosCriterio(c.id) });
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const tituloFase = `${posicao ? `Fase ${posicao}: ` : ''}${nomeDaFase(fase)}`;
  const siglaOrgao = concurso?.orgao || concurso?.banca || '';
  const caraterInfo = config?.carater ? CARATER_LABEL[config.carater] : null;

  const comRegistro = criterios.filter((c) => ultimos[c.id]);
  const aptos = comRegistro.filter((c) => ultimos[c.id].atingiu_indice).length;
  const emAjuste = comRegistro.length - aptos;
  const semRegistro = criterios.length - comRegistro.length;
  const temIndicesPorSexo = criterios.some((c) => c.indice_masculino && c.indice_feminino);

  const dias = fase?.data_fase ? diasEntreHojeE(fase.data_fase) : NaN;
  const tempoAteTeste = Number.isNaN(dias) ? 'Data ainda não definida'
    : dias > 0 ? `${dias} ${dias === 1 ? 'dia' : 'dias'}${dias >= 14 ? ` (≈ ${Math.floor(dias / 7)} semanas)` : ''}`
    : dias === 0 ? 'É hoje' : `Realizado há ${-dias} ${dias === -1 ? 'dia' : 'dias'}`;

  let dica = 'Registre um simulado de cada modalidade para acompanhar a evolução até o dia do teste.';
  if (!Number.isNaN(dias) && fase?.data_fase) {
    if (dias > 21) dica = `Simule o teste em condições reais (horário, piso e clima do local) a partir de ${formatDate(somarDiasISO(fase.data_fase, -21))}, três semanas antes da aplicação, para acostumar corpo e cabeça.`;
    else if (dias > 2) dica = `Faltam ${dias} dias: mantenha simulados leves e priorize sono e hidratação. Evite treinos exaustivos nas 48 horas antes do teste.`;
    else if (dias >= 0) dica = 'Reta final: descanse, confira a vestimenta e o atestado exigidos e chegue com antecedência ao local.';
    else dica = 'O teste já passou. Registre o resultado oficial na página da fase para manter o histórico do concurso.';
  }

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-8">
      {/* Trilha + ações rápidas */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-2 text-label-sm font-label-sm text-on-surface-variant">
          <Link href="/estudo" className="hover:text-primary transition-colors flex items-center gap-1">
            <span className="material-symbols-outlined text-sm">home</span> Concursos
          </Link>
          <span className="text-outline-variant">/</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="text-outline-variant">/</span>
          <Link href={base} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="text-outline-variant">/</span>
          <Link href={`${base}/fases/${params.faseId}`} className="text-primary font-bold hover:underline">{tituloFase}</Link>
          <span className="text-outline-variant">/</span>
          <span className="text-on-surface font-semibold">Configuração e Modalidades</span>
        </nav>
        <div className="flex items-center gap-3 shrink-0">
          <Link href={base} className="tactile-bounce px-4 py-2 rounded-full bg-surface-container-lowest text-primary border border-outline-variant/50 font-label-sm text-label-sm shadow-sm flex items-center gap-2 hover:bg-surface-container-low">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao Cargo
          </Link>
          <button type="button" onClick={novaModalidade} className="tactile-bounce px-5 py-2.5 rounded-full bg-primary text-on-primary font-label-sm text-label-sm shadow-md hover:bg-opacity-95 flex items-center gap-2">
            <span className="material-symbols-outlined text-base">add_circle</span> Adicionar Modalidade / Teste
          </button>
        </div>
      </div>

      {/* Visão geral da fase */}
      <section className={`${CARD} bg-surface-container-lowest rounded-xl p-6 md:p-8 relative overflow-hidden`}>
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-primary-container/40 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-64 h-64 bg-secondary-container/40 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-sm font-label-sm">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              {caraterInfo ? caraterInfo.curto : 'Caráter não informado'}{siglaOrgao ? ` • ${siglaOrgao}` : ''}
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-primary tracking-tight">{tituloFase}</h1>
            <p className="text-on-surface-variant font-body-md text-body-md">
              {caraterInfo ? caraterInfo.texto : 'Informe o caráter do TAF nas regras gerais ao lado, conforme o edital.'} Mantenha seu ritmo de treinos constante, com disciplina.
            </p>
            <div className="flex flex-wrap items-center gap-3 md:gap-6 pt-2 text-on-surface-variant font-body-md text-sm">
              <div className="flex items-center gap-2 bg-surface-container-low px-4 py-2 rounded-full">
                <span className="material-symbols-outlined text-primary">calendar_month</span>
                <span><strong>Data de aplicação:</strong> {fase?.data_fase ? formatDate(fase.data_fase) : 'a definir'}</span>
              </div>
              <div className="flex items-center gap-2 bg-secondary-container/50 px-4 py-2 rounded-full text-on-secondary-container">
                <span className="material-symbols-outlined">timelapse</span>
                <span><strong>{dias > 0 ? 'Tempo até o teste:' : 'Situação:'}</strong> {tempoAteTeste}</span>
              </div>
            </div>
          </div>
          <div className="bg-secondary-fixed/30 border border-secondary-fixed-dim/60 rounded-lg p-5 flex items-center gap-4 lg:w-80 shadow-sm shrink-0">
            <div className="w-12 h-12 rounded-full bg-secondary text-on-secondary flex items-center justify-center shrink-0 shadow-inner">
              <span className="material-symbols-outlined text-2xl">award_star</span>
            </div>
            <div>
              <p className="text-label-sm font-label-sm text-on-secondary-container">Regra Geral de Avaliação</p>
              <p className="text-xs text-secondary font-semibold leading-relaxed mt-1">
                {criterios.length === 0
                  ? 'Cadastre as modalidades e os índices mínimos exigidos no edital.'
                  : temIndicesPorSexo
                    ? 'Índices mínimos obrigatórios para os sexos masculino e feminino fixados no edital.'
                    : 'Índices mínimos obrigatórios fixados no edital para cada modalidade.'}
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter items-start">
        {/* Modalidades cadastradas */}
        <section className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-1">
            <div>
              <h2 className="text-headline-md font-headline-md text-primary">Modalidades Cadastradas</h2>
              <p className="text-label-sm font-label-sm text-on-surface-variant">
                {criterios.length} {criterios.length === 1 ? 'teste definido' : 'testes definidos'} no edital{siglaOrgao ? ` do ${siglaOrgao}` : ''}
              </p>
            </div>
            {criterios.length > 0 && (
              <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm">
                {aptos} {aptos === 1 ? 'Apto' : 'Aptos'} • {emAjuste} Em Ajuste{semRegistro > 0 ? ` • ${semRegistro} sem simulado` : ''}
              </span>
            )}
          </div>

          {criterios.length === 0 && (
            <div className={`${CARD} bg-surface-container-lowest rounded-lg p-8 text-center space-y-3`}>
              <span className="material-symbols-outlined text-4xl text-outline-variant">fitness_center</span>
              <p className="text-sm text-on-surface-variant">Nenhuma modalidade cadastrada ainda. Use o formulário ao lado com os testes e índices do edital.</p>
              <button type="button" onClick={novaModalidade} className="tactile-bounce px-4 py-2 rounded-full bg-primary-fixed/60 text-primary text-xs font-bold">Cadastrar primeira modalidade</button>
            </div>
          )}

          {criterios.map((c, i) => {
            const ultimo = ultimos[c.id];
            const gen: GeneroModalidade = c.genero || (c.indice_masculino && !c.indice_feminino ? 'masculino' : !c.indice_masculino && c.indice_feminino ? 'feminino' : 'ambos');
            const caixas: { sexo: 'male' | 'female'; titulo: string; valor: string | null }[] = [];
            if (gen !== 'feminino') caixas.push({ sexo: 'male', titulo: 'Índice Mínimo Masculino', valor: c.indice_masculino });
            if (gen !== 'masculino') caixas.push({ sexo: 'female', titulo: 'Índice Mínimo Feminino', valor: c.indice_feminino });
            return (
              <div key={c.id} className={`${CARD} bg-surface-container-lowest rounded-lg p-6 hover:shadow-lg transition-all space-y-4 ${editandoId === c.id ? 'ring-2 ring-secondary-fixed' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${CORES_ICONE[i % CORES_ICONE.length]}`}>
                      <span className="material-symbols-outlined text-2xl">{c.icone || iconePorNome(c.nome)}</span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-headline-md text-lg text-on-surface font-bold">{i + 1}. {c.nome}</h3>
                      {c.descricao && <p className="text-xs text-on-surface-variant font-medium">{c.descricao}</p>}
                    </div>
                  </div>
                  {ultimo ? (
                    <button type="button" onClick={() => abrirHistorico(c)} title={`Último simulado em ${formatDate(ultimo.data_simulado)} — ver histórico`} className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label-sm text-label-sm hover:opacity-90 ${ultimo.atingiu_indice ? 'bg-secondary-fixed text-on-secondary-fixed' : 'bg-error-container text-on-error-container'}`}>
                      <span className="material-symbols-outlined text-sm font-bold">{ultimo.atingiu_indice ? 'check_circle' : 'warning'}</span>
                      <span>Meu Treino: {ultimo.resultado_obtido} ({ultimo.atingiu_indice ? 'Apto ✓' : 'Em ajuste'})</span>
                    </button>
                  ) : (
                    <button type="button" onClick={() => abrirSimulado(c)} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-on-surface-variant font-label-sm text-label-sm hover:bg-surface-container-high">
                      <span className="material-symbols-outlined text-sm">pending</span> Meu Treino: sem simulado
                    </button>
                  )}
                </div>

                <div className={`grid grid-cols-1 ${caixas.length > 1 ? 'md:grid-cols-2' : ''} gap-3 pt-2`}>
                  {caixas.map((cx) => (
                    <div key={cx.sexo} className="p-3.5 rounded bg-surface-container-low border border-surface-container-high/70 space-y-1">
                      <span className="text-label-sm font-label-sm text-primary flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">{cx.sexo}</span> {cx.titulo}
                      </span>
                      <p className="text-sm font-semibold text-on-surface">{cx.valor || 'Não informado'}</p>
                      {c.tempo_limite && <p className="text-xs text-on-surface-variant">Tempo limite: {c.tempo_limite}</p>}
                    </div>
                  ))}
                </div>

                {(c.regra || c.tentativas) && (
                  <div className="flex items-start gap-2 bg-surface-container/60 p-3 rounded text-xs text-on-surface-variant">
                    <span className="material-symbols-outlined text-primary text-base shrink-0 mt-0.5">info</span>
                    <span>
                      <strong>Regras de Execução &amp; Faltas:</strong> {c.regra || ''}
                      {c.tentativas && <>{c.regra ? ' ' : ''}<strong>Tentativas:</strong> {c.tentativas}.</>}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-surface-container-high">
                  <button type="button" onClick={() => excluir(c)} title="Excluir modalidade" className="mr-auto w-8 h-8 rounded-full flex items-center justify-center text-outline hover:text-error hover:bg-error-container/30 transition-all">
                    <span className="material-symbols-outlined text-sm">delete</span>
                  </button>
                  <button type="button" onClick={() => editar(c)} className="tactile-bounce text-xs font-semibold text-on-surface-variant hover:text-primary px-3 py-1.5 rounded-full flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">edit</span> Editar Regras
                  </button>
                  <button type="button" onClick={() => abrirSimulado(c)} className="tactile-bounce text-xs font-semibold text-primary px-3 py-1.5 rounded-full bg-primary-fixed/40 hover:bg-primary-fixed flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">history</span> Registrar Simulado
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        {/* Coluna lateral: cadastro / edição */}
        <aside className="lg:col-span-4 lg:sticky lg:top-28 space-y-6">
          <div ref={formRef} className={`${CARD_MINT} bg-surface-container-lowest rounded-lg p-6 space-y-5 scroll-mt-28`}>
            <div className="flex items-center justify-between border-b border-surface-container pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed text-sm">
                  <span className="material-symbols-outlined text-base">tune</span>
                </div>
                <h3 className="font-headline-md text-base text-secondary font-bold">{editandoId ? 'Editar Regra / Teste' : 'Cadastrar Nova Regra / Teste'}</h3>
              </div>
              <span className="material-symbols-outlined text-on-surface-variant text-lg">fitness_center</span>
            </div>

            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvarModalidade(); }}>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Nome da Atividade / Modalidade</label>
                <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} className={INPUT} placeholder="Ex: Salto em Altura, Tiro de 50m..." type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Descrição curta</label>
                <input value={descricao} onChange={(e) => setDescricao(e.target.value)} className={INPUT} placeholder="Ex: Resistência aeróbica" type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Gênero / Categoria</label>
                <select value={genero} onChange={(e) => setGenero(e.target.value as GeneroModalidade)} className={INPUT}>
                  <option value="ambos">Ambos os Sexos (Tabelas Distintas)</option>
                  <option value="masculino">Exclusivo Masculino</option>
                  <option value="feminino">Exclusivo Feminino</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {genero !== 'feminino' && (
                  <div>
                    <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">{genero === 'ambos' ? 'Índice Mín. Masc.' : 'Índice Mínimo'}</label>
                    <input value={indiceMasc} onChange={(e) => setIndiceMasc(e.target.value)} className={`${INPUT} px-3 py-2`} placeholder="Ex: 5 reps ou 2.400m" type="text" />
                  </div>
                )}
                {genero !== 'masculino' && (
                  <div>
                    <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">{genero === 'ambos' ? 'Índice Mín. Fem.' : 'Índice Mínimo'}</label>
                    <input value={indiceFem} onChange={(e) => setIndiceFem(e.target.value)} className={`${INPUT} px-3 py-2`} placeholder="Ex: 15 s ou 2.000m" type="text" />
                  </div>
                )}
                <div className={genero === 'ambos' ? 'col-span-2' : ''}>
                  <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Tempo Limite</label>
                  <input value={tempoLimite} onChange={(e) => setTempoLimite(e.target.value)} className={`${INPUT} px-3 py-2`} placeholder="Ex: 60s ou 12 min" type="text" />
                </div>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Tentativas Máximas no Dia</label>
                <input value={tentativas} onChange={(e) => setTentativas(e.target.value)} className={INPUT} placeholder="Ex: 2 tentativas (intervalo mín. de 15 min)" type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Regras de Execução &amp; Faltas</label>
                <textarea value={regra} onChange={(e) => setRegra(e.target.value)} rows={3} className="w-full bg-surface-container-low border-0 rounded-2xl px-4 py-2.5 text-sm text-on-surface focus:ring-2 focus:ring-secondary-fixed focus:bg-surface-container-lowest transition-all placeholder:text-outline-variant resize-none" placeholder="Postura, o que invalida a repetição, penalidades..." />
              </div>
              <div className="pt-1 flex items-center gap-3">
                <button type="submit" disabled={!nome.trim() || salvando} className="tactile-bounce flex-1 py-3 rounded-full bg-primary text-on-primary font-label-sm text-label-sm shadow-md hover:bg-opacity-95 text-center disabled:opacity-50">
                  {salvando ? 'Salvando...' : editandoId ? 'Salvar Alterações' : 'Salvar Modalidade'}
                </button>
                <button type="button" onClick={limparForm} className="tactile-bounce px-4 py-3 rounded-full bg-surface-container-low text-on-surface-variant font-label-sm text-label-sm hover:bg-surface-container text-center">
                  Cancelar
                </button>
              </div>
            </form>

            {/* Regras gerais do TAF — valem para todas as modalidades */}
            <div className="space-y-4 pt-4 border-t border-surface-container">
              <p className="text-[11px] font-bold uppercase tracking-wide text-outline">Regras gerais do TAF (todas as modalidades)</p>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Caráter da Fase</label>
                <select value={carater || ''} onChange={(e) => setCarater((e.target.value || null) as TafConfig['carater'])} className={INPUT}>
                  <option value="">Não informado</option>
                  <option value="eliminatorio">Eliminatório (Apto / Inapto)</option>
                  <option value="classificatorio">Classificatório</option>
                  <option value="eliminatorio_classificatorio">Eliminatório e Classificatório</option>
                </select>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Vestimenta Obrigatória</label>
                <input value={vestimenta} onChange={(e) => setVestimenta(e.target.value)} className={INPUT} placeholder="Ex: Tênis apropriado, calção/bermuda, traje de banho" type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface-variant mb-1.5">Atestado Médico Exigido</label>
                {editandoAtestado || !atestado ? (
                  <textarea value={atestado} onChange={(e) => setAtestado(e.target.value)} onFocus={() => setEditandoAtestado(true)} rows={3} className="w-full bg-surface-container-low border-0 rounded-2xl px-4 py-2.5 text-sm text-on-surface focus:ring-2 focus:ring-secondary-fixed focus:bg-surface-container-lowest transition-all placeholder:text-outline-variant resize-none" placeholder="Tipo de atestado, validade e o que deve constar, conforme o edital" />
                ) : (
                  <button type="button" onClick={() => setEditandoAtestado(true)} title="Editar" className="w-full text-left p-3 bg-secondary-container/30 border border-secondary-fixed rounded-lg text-xs text-on-secondary-container leading-relaxed hover:bg-secondary-container/50">
                    <span className="font-bold flex items-center gap-1 text-secondary mb-1">
                      <span className="material-symbols-outlined text-sm">verified</span> Exigido no edital
                    </span>
                    <span className="whitespace-pre-line">{atestado}</span>
                  </button>
                )}
              </div>
              {geralAlterado && (
                <button type="button" onClick={salvarGeral} disabled={salvandoGeral} className="tactile-bounce w-full py-2.5 rounded-full bg-secondary text-on-secondary font-label-sm text-label-sm disabled:opacity-50">
                  {salvandoGeral ? 'Salvando...' : 'Salvar regras gerais'}
                </button>
              )}
            </div>
          </div>

          {/* Dica de treino (sem mascote) */}
          <div className={`${CARD} bg-surface-container-lowest rounded-lg p-5 flex items-center gap-4`}>
            <div className="w-12 h-12 rounded-full bg-primary-container flex items-center justify-center text-primary shrink-0">
              <span className="material-symbols-outlined text-2xl">tips_and_updates</span>
            </div>
            <div>
              <h4 className="font-bold text-sm text-primary">Dica de treino</h4>
              <p className="text-xs text-on-surface-variant mt-0.5">{dica}</p>
            </div>
          </div>
        </aside>
      </div>

      {/* Registrar simulado */}
      {modalSimulado && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalSimulado(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">{modalSimulado.nome} · Registrar Simulado</h3>
            {(modalSimulado.indice_masculino || modalSimulado.indice_feminino) && (
              <p className="text-xs text-on-surface-variant bg-surface-container-low rounded-lg p-2.5">
                Índice do edital: {[modalSimulado.indice_masculino && `masc. ${modalSimulado.indice_masculino}`, modalSimulado.indice_feminino && `fem. ${modalSimulado.indice_feminino}`].filter(Boolean).join(' · ')}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Data</label>
                <input type="date" value={dataSimulado} onChange={(e) => setDataSimulado(e.target.value)} className="w-full bg-surface-container-low border-0 rounded-lg px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Resultado obtido *</label>
                <input value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="Ex: 2.450m ou 6 reps" className="w-full bg-surface-container-low border-0 rounded-lg px-3 py-2 text-sm" autoFocus />
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1.5">Atingiu o índice do edital?</label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setAtingiu(true)} className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${atingiu ? 'bg-secondary text-on-secondary' : 'bg-surface-container text-outline'}`}>
                  <span className="material-symbols-outlined text-base">check_circle</span> SIM
                </button>
                <button type="button" onClick={() => setAtingiu(false)} className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${!atingiu ? 'bg-error text-on-error' : 'bg-surface-container text-outline'}`}>
                  <span className="material-symbols-outlined text-base">cancel</span> NÃO
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Observações (opcional)</label>
              <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={2} placeholder="Clima, piso, sensação..." className="w-full bg-surface-container-low border-0 rounded-lg px-3 py-2 text-sm resize-none" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalSimulado(null)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={salvarSimulado} disabled={!resultado.trim() || salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">
                {salvando ? 'Salvando...' : 'Salvar Registro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Histórico */}
      {historico && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setHistorico(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-md w-full space-y-3 max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Histórico — {historico.criterio.nome}</h3>
            {historico.registros.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Nenhum registro ainda.</p>
            ) : (
              <div className="space-y-2">
                {historico.registros.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-on-surface">{r.resultado_obtido}</p>
                      <p className="text-xs text-on-surface-variant">{formatDate(r.data_simulado)}{r.observacoes ? ` · ${r.observacoes}` : ''}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${r.atingiu_indice ? 'bg-secondary-container text-on-secondary-container' : 'bg-error-container text-on-error-container'}`}>
                      {r.atingiu_indice ? 'Apto' : 'Em ajuste'}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => { const c = historico.criterio; setHistorico(null); abrirSimulado(c); }} className="flex-1 py-2 rounded-full bg-primary-container text-on-primary-container text-sm font-bold">Novo registro</button>
              <button type="button" onClick={() => setHistorico(null)} className="flex-1 py-2 rounded-full bg-surface-container text-on-surface text-sm font-bold">Fechar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
