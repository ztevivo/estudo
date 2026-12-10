'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, getFases,
  getChecklistItems, createChecklistItem, updateChecklistItem, deleteChecklistItem,
  getEtapaConfig, salvarEtapaConfig,
  getFicRegistros, salvarFicRegistro, excluirFicRegistro,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import type { Fase, Cargo, Concurso, ChecklistItem, EtapaConfig, StatusChecklistItem, FicRegistro, SecaoFic } from '@/types/estudo';
import { formatDate, hojeISOLocal, diasEntreHojeE, somarDiasISO } from '@/lib/utils/format';

/** Investigação Social e Documental — redesenho do Stitch em 28/set/2026
 * . Certidões = estudo_fase_checklist_item (órgão emissor em
 *  "local", chave de validação, emissão, validade, previsão de
 *  retirada e anexo). Regras gerais em estudo_fase_etapa_config
 *  (caráter, aviso, entrega, validade em dias, modelo da FIC para
 *  baixar). A FIC (residências, ocupações, veículos/CNH, referências)
 *  é do próprio usuário e vale para qualquer concurso
 *  (estudo_fic_registro). */

const CARD = 'border border-surface-container-high shadow-[0_16px_36px_-12px_rgba(122,83,101,0.07)]';
const CAMPO = 'w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary rounded-2xl py-2.5 px-3 text-sm text-on-surface placeholder:text-outline-variant';

const ORGAOS_SUGERIDOS = [
  'Justiça Estadual (TJ) — Criminal',
  'Justiça Federal (TRF)',
  'Justiça Eleitoral (TSE / TRE)',
  'Justiça Militar (STM / Auditoria Militar)',
  'Fazenda Pública (SEFAZ / Receita Federal)',
  'Polícia Civil — Antecedentes Criminais',
];

const CARATER_LABEL: Record<NonNullable<EtapaConfig['carater']>, string> = {
  eliminatorio: 'Caráter Eliminatório (Recomendado ou Contraindicado)',
  classificatorio: 'Caráter Classificatório',
  eliminatorio_classificatorio: 'Caráter Eliminatório e Classificatório',
};

const SECOES_FIC: Record<SecaoFic, { icone: string; titulo: string; rotuloTitulo: string; rotuloDetalhe: string; usaPeriodo: boolean; rotuloConfirmado: string }> = {
  residencia: { icone: 'home_pin', titulo: 'Histórico Residencial (Últimos 5 Anos)', rotuloTitulo: 'Endereço', rotuloDetalhe: 'Observação (ex.: comprovante)', usaPeriodo: true, rotuloConfirmado: 'Comprovante em mãos' },
  profissional: { icone: 'work', titulo: 'Histórico Profissional & Ocupações', rotuloTitulo: 'Cargo / função', rotuloDetalhe: 'Empresa ou órgão', usaPeriodo: true, rotuloConfirmado: 'Documento comprobatório em mãos' },
  veiculo: { icone: 'directions_car', titulo: 'Veículos e Habilitação (CNH)', rotuloTitulo: 'Item (ex.: CNH Categoria B)', rotuloDetalhe: 'Situação (ex.: válida até 08/2028)', usaPeriodo: false, rotuloConfirmado: 'Regular' },
  referencia: { icone: 'groups', titulo: 'Referências Pessoais Fornecidas', rotuloTitulo: 'Nome', rotuloDetalhe: 'Relação (ex.: supervisor, vizinho há 5 anos)', usaPeriodo: false, rotuloConfirmado: 'Referência confirmada (avisada)' },
};
const ORDEM_FIC: SecaoFic[] = ['residencia', 'profissional', 'veiculo', 'referencia'];

type Tom = 'ok' | 'pendente' | 'erro' | 'neutro';
type Situacao = { label: string; tom: Tom };

function situacaoCertidao(item: ChecklistItem, dataRef: string | null, hoje: string): Situacao {
  if (item.status === 'nao_aplica') return { label: 'Não se aplica', tom: 'neutro' };
  if (item.status === 'expirado' || (item.data_validade && item.data_validade < hoje)) return { label: 'Expirado', tom: 'erro' };
  if (item.status === 'concluido') {
    if (item.data_validade && dataRef && item.data_validade < dataRef) return { label: 'Vence antes da entrega', tom: 'erro' };
    return { label: item.arquivo_url ? 'Anexado ✓' : 'Emitida', tom: 'ok' };
  }
  return { label: 'Pendente de Emissão', tom: 'pendente' };
}

function nomeDaFase(fase: Fase | null): string {
  const t = (fase?.tipo_fase || '').replace(/_/g, ' ').trim();
  if (!t || t.toLowerCase() === 'investigação' || t.toLowerCase() === 'investigacao') return 'Investigação Social';
  return t;
}

export default function InvestigacaoSocialPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<number | null>(null);
  const [itens, setItens] = useState<ChecklistItem[]>([]);
  const [config, setConfig] = useState<EtapaConfig | null>(null);
  const [fic, setFic] = useState<FicRegistro[]>([]);
  const [loading, setLoading] = useState(true);
  const [salvando, setSalvando] = useState(false);

  // Formulário lateral (certidão)
  const formRef = useRef<HTMLElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [orgao, setOrgao] = useState('');
  const [abrangencia, setAbrangencia] = useState('');
  const [codigo, setCodigo] = useState('');
  const [emissao, setEmissao] = useState('');
  const [validade, setValidade] = useState('');
  const [retirada, setRetirada] = useState('');
  const [status, setStatus] = useState<StatusChecklistItem>('pendente');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [arquivoAtual, setArquivoAtual] = useState<string | null>(null);

  // Regras do edital
  const [modalRegras, setModalRegras] = useState(false);
  const [rCarater, setRCarater] = useState<EtapaConfig['carater']>(null);
  const [rAviso, setRAviso] = useState('');
  const [rEntrega, setREntrega] = useState('');
  const [rValidade, setRValidade] = useState('');
  const [rModelo, setRModelo] = useState<File | null>(null);

  // FIC
  const [modalFic, setModalFic] = useState(false);
  const [abaFic, setAbaFic] = useState<SecaoFic>('residencia');
  const [ficEditId, setFicEditId] = useState<string | null>(null);
  const [ficTitulo, setFicTitulo] = useState('');
  const [ficDetalhe, setFicDetalhe] = useState('');
  const [ficPeriodo, setFicPeriodo] = useState('');
  const [ficConfirmado, setFicConfirmado] = useState(false);

  const carregarItens = useCallback(async () => setItens(await getChecklistItems(params.faseId)), [params.faseId]);
  const carregarFic = useCallback(async () => setFic(await getFicRegistros()), []);

  useEffect(() => {
    async function carregar() {
      const [f, cg, cfg] = await Promise.all([getFaseById(params.faseId), getCargoById(params.cargoId), getEtapaConfig(params.faseId)]);
      setFase(f);
      setCargo(cg);
      setConfig(cfg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (f) {
        const todas = await getFases(params.cargoId);
        const mesmas = todas.filter((x) => x.categoria === f.categoria);
        const i = mesmas.findIndex((x) => x.id === f.id);
        setPosicao(i >= 0 ? i + 1 : null);
      }
      await Promise.all([carregarItens(), carregarFic()]);
      setLoading(false);
    }
    carregar();
  }, [params.faseId, params.cargoId, carregarItens, carregarFic]);

  const validadeDias = config?.validade_dias || null;

  // ---------- Certidões ----------
  function limparForm() {
    setEditandoId(null); setNome(''); setOrgao(''); setAbrangencia(''); setCodigo('');
    setEmissao(''); setValidade(''); setRetirada(''); setStatus('pendente');
    setArquivo(null); setArquivoAtual(null);
    if (arquivoRef.current) arquivoRef.current.value = '';
  }

  function focarForm() {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => nomeRef.current?.focus(), 300);
  }

  function novaCertidao() {
    limparForm();
    focarForm();
  }

  function editar(item: ChecklistItem, reemitir = false) {
    setEditandoId(item.id);
    setNome(item.nome);
    setOrgao(item.local || '');
    setAbrangencia(item.descricao || '');
    setCodigo(item.codigo_validacao || '');
    setEmissao(reemitir ? '' : item.data_emissao || '');
    setValidade(reemitir ? '' : item.data_validade || '');
    setRetirada(item.data_agendada || '');
    setStatus(reemitir ? 'pendente' : item.status === 'expirado' ? 'pendente' : item.status);
    setArquivo(null);
    setArquivoAtual(reemitir ? null : item.arquivo_url);
    if (arquivoRef.current) arquivoRef.current.value = '';
    focarForm();
  }

  function aoMudarEmissao(v: string) {
    setEmissao(v);
    if (v && validadeDias) setValidade(somarDiasISO(v, validadeDias));
  }

  async function salvar() {
    if (!nome.trim()) return;
    if (arquivo && arquivo.size > 15 * 1024 * 1024) {
      alert('O arquivo passa de 15 MB. Reduza e tente de novo.');
      return;
    }
    setSalvando(true);
    try {
      const url = arquivo ? await uploadEstudoArquivo(arquivo, 'checklist') : arquivoAtual;
      const emitida = !!emissao || !!url;
      const dados = {
        nome: nome.trim(),
        categoria: 'Certidões',
        local: orgao.trim() || null,
        descricao: abrangencia.trim() || null,
        codigo_validacao: codigo.trim() || null,
        data_emissao: emissao || null,
        data_validade: validade || null,
        data_agendada: retirada || null,
        arquivo_url: url,
        // Com emissão ou arquivo, a certidão pendente passa a emitida.
        status: status === 'pendente' && emitida ? 'concluido' as StatusChecklistItem : status,
      };
      if (editandoId) await updateChecklistItem(editandoId, dados);
      else await createChecklistItem({ fase_id: params.faseId, ...dados });
      limparForm();
      await carregarItens();
    } catch (err) {
      console.error('Erro ao salvar certidão:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!editandoId) return;
    const item = itens.find((i) => i.id === editandoId);
    if (!confirm(`Excluir "${item?.nome || 'esta certidão'}" do dossiê?`)) return;
    if (await deleteChecklistItem(editandoId)) {
      limparForm();
      await carregarItens();
    } else {
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  // ---------- Regras ----------
  function abrirRegras() {
    setRCarater(config?.carater || null);
    setRAviso(config?.aviso_edital || '');
    setREntrega(config?.data_entrega || '');
    setRValidade(config?.validade_dias ? String(config.validade_dias) : '');
    setRModelo(null);
    setModalRegras(true);
  }

  async function salvarRegras() {
    setSalvando(true);
    try {
      const dias = parseInt(rValidade, 10);
      const modeloUrl = rModelo ? await uploadEstudoArquivo(rModelo, 'checklist') : config?.modelo_url || null;
      const cfg = await salvarEtapaConfig(params.faseId, {
        carater: rCarater,
        aviso_edital: rAviso.trim() || null,
        data_entrega: rEntrega || null,
        validade_dias: Number.isFinite(dias) && dias > 0 ? dias : null,
        modelo_url: modeloUrl,
      });
      setConfig(cfg);
      setModalRegras(false);
    } catch (err) {
      console.error('Erro ao salvar regras da etapa:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  // ---------- FIC ----------
  function limparFic() {
    setFicEditId(null); setFicTitulo(''); setFicDetalhe(''); setFicPeriodo(''); setFicConfirmado(false);
  }

  function abrirFic(secao: SecaoFic = 'residencia') {
    setAbaFic(secao);
    limparFic();
    setModalFic(true);
  }

  function editarFic(r: FicRegistro) {
    setFicEditId(r.id); setFicTitulo(r.titulo); setFicDetalhe(r.detalhe || ''); setFicPeriodo(r.periodo || ''); setFicConfirmado(r.confirmado);
  }

  async function salvarFic() {
    if (!ficTitulo.trim()) return;
    setSalvando(true);
    try {
      await salvarFicRegistro({
        id: ficEditId || undefined,
        secao: abaFic,
        titulo: ficTitulo.trim(),
        detalhe: ficDetalhe.trim() || null,
        periodo: SECOES_FIC[abaFic].usaPeriodo ? (ficPeriodo.trim() || null) : null,
        confirmado: ficConfirmado,
      });
      limparFic();
      await carregarFic();
    } catch (err) {
      console.error('Erro ao salvar FIC:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function removerFic(r: FicRegistro) {
    if (!confirm(`Excluir "${r.titulo}" da FIC?`)) return;
    if (await excluirFicRegistro(r.id)) {
      if (ficEditId === r.id) limparFic();
      await carregarFic();
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const faseLabel = `${posicao ? `Fase ${posicao}: ` : ''}${nomeDaFase(fase)}`;
  const hoje = hojeISOLocal();
  const dataRef = config?.data_entrega || fase?.data_fase || null;

  const considerados = itens.filter((i) => i.status !== 'nao_aplica');
  const situacoes = considerados.map((i) => situacaoCertidao(i, dataRef, hoje));
  const nOk = situacoes.filter((s) => s.tom === 'ok').length;
  const nPend = situacoes.filter((s) => s.tom === 'pendente').length;
  const nErro = situacoes.filter((s) => s.tom === 'erro').length;
  const anexadas = considerados.filter((i) => i.arquivo_url).length;
  const pct = considerados.length ? Math.round((nOk / considerados.length) * 100) : 0;

  const ficPorSecao = (s: SecaoFic) => fic.filter((r) => r.secao === s);
  const secoesPreenchidas = ORDEM_FIC.filter((s) => ficPorSecao(s).length > 0).length;
  const pctFic = Math.round((secoesPreenchidas / ORDEM_FIC.length) * 100);

  const conselhoFic = 'Não omita nenhuma informação na FIC: ocultar ocorrências ou boletins antigos costuma pesar mais do que o fato em si. Transparência sempre.';
  let dica = conselhoFic;
  if (validadeDias && dataRef) {
    const inicio = somarDiasISO(dataRef, -validadeDias);
    dica = diasEntreHojeE(inicio) > 0
      ? `As certidões valem ${validadeDias} dias: emita a partir de ${formatDate(inicio)} para chegarem válidas à entrega de ${formatDate(dataRef)}. ${conselhoFic}`
      : `As certidões valem ${validadeDias} dias: as emitidas desde ${formatDate(inicio)} servem para a entrega de ${formatDate(dataRef)}. ${conselhoFic}`;
  }

  const secaoAtual = SECOES_FIC[abaFic];

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16">
      {/* Trilha + ações */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <nav aria-label="Trilha" className="flex flex-wrap items-center gap-1.5 text-label-sm font-label-sm text-on-surface-variant">
          <Link href="/estudo" className="hover:text-primary transition-colors">Concursos</Link>
          <span className="material-symbols-outlined text-[14px] text-outline-variant">chevron_right</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-[14px] text-outline-variant">chevron_right</span>
          <Link href={base} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="material-symbols-outlined text-[14px] text-outline-variant">chevron_right</span>
          <Link href={`${base}/fases/${params.faseId}`} className="text-primary font-bold hover:underline">{faseLabel}</Link>
        </nav>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={base} className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-low text-on-surface-variant hover:text-primary hover:bg-surface-container font-bold text-label-sm font-label-sm border border-surface-container-high">
            <span className="material-symbols-outlined text-[18px]">arrow_back</span> Voltar ao Cargo
          </Link>
          {config?.modelo_url ? (
            <a href={config.modelo_url} target="_blank" rel="noreferrer" className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container hover:bg-secondary-fixed-dim font-bold text-label-sm font-label-sm shadow-sm">
              <span className="material-symbols-outlined text-[18px]">download</span> Baixar Ficha Cadastral (FIC)
            </a>
          ) : (
            <button type="button" onClick={abrirRegras} title="Envie o modelo oficial da FIC nas regras do edital" className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container hover:bg-secondary-fixed-dim font-bold text-label-sm font-label-sm shadow-sm">
              <span className="material-symbols-outlined text-[18px]">upload</span> Enviar modelo da FIC
            </button>
          )}
          <button type="button" onClick={novaCertidao} className="tactile-bounce inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary hover:opacity-95 font-bold text-label-sm font-label-sm shadow-sm">
            <span className="material-symbols-outlined text-[18px]">add_circle</span> Adicionar Certidão / Documento
          </button>
        </div>
      </div>

      {/* Hero da fase */}
      <section className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 lg:p-8 mb-8 relative overflow-hidden`}>
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-primary-container/30 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 w-48 h-48 bg-secondary-container/40 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary-container text-on-primary-container text-label-sm font-label-sm border border-primary/20 shadow-sm">
              <span className="material-symbols-outlined text-[18px] text-primary">verified_user</span>
              <span>{faseLabel} — {config?.carater ? CARATER_LABEL[config.carater] : 'caráter não informado'}</span>
            </div>
            <h1 className="text-headline-lg-mobile md:text-headline-md font-headline-md text-on-surface tracking-tight">Dossiê de Idoneidade e Certidões de Registro</h1>
            <p className="text-body-md font-body-md text-on-surface-variant leading-relaxed">
              Avaliação da conduta moral e social e da idoneidade do candidato ao longo do certame. Reúna as certidões exigidas{concurso?.orgao ? ` pelo edital do ${concurso.orgao}` : ''} dentro do prazo de validade e com autenticação eletrônica.
            </p>
          </div>
          <div className="bg-surface-container-low p-5 rounded-[1.5rem] border border-surface-container-high min-w-[260px] flex flex-col justify-center">
            <div className="flex items-center justify-between mb-2">
              <span className="text-label-sm font-label-sm text-on-surface-variant">Progresso do Dossiê</span>
              <span className="text-label-sm font-label-sm text-primary font-bold">{pct}% completo</span>
            </div>
            <div className="w-full bg-surface-container-high h-3 rounded-full overflow-hidden mb-3">
              <div className="bg-primary h-full rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex items-center justify-between text-body-md font-body-md">
              <span className="text-on-surface-variant font-medium text-sm">Certidões Anexadas:</span>
              <span className="font-bold text-on-surface text-[18px]">{anexadas} <span className="text-outline text-sm font-normal">/ {considerados.length}</span></span>
            </div>
          </div>
        </div>
        {/* Regra do edital */}
        <div className="relative z-10 mt-6 pt-5 border-t border-surface-container-high">
          <div className="flex items-start gap-3 bg-secondary-fixed/30 p-4 rounded-2xl text-secondary">
            <span className="material-symbols-outlined text-[22px] shrink-0 mt-0.5">schedule</span>
            <div className="text-sm font-body-md flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <strong className="font-bold">Regra do Edital sobre Validade das Certidões{validadeDias ? `: ${validadeDias} dias` : ''}</strong>
                <button type="button" onClick={abrirRegras} className="text-xs font-bold hover:underline flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">edit</span> Editar regras
                </button>
              </div>
              <p className="whitespace-pre-line mt-0.5">
                {config?.aviso_edital || 'Ainda não cadastrada. Registre o prazo de emissão exigido e a data de entrega do dossiê para o sistema avisar quando uma certidão vencer.'}
              </p>
              {dataRef && <p className="text-xs font-bold mt-1">{config?.data_entrega ? 'Entrega do dossiê' : 'Data da fase'}: {formatDate(dataRef)}</p>}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 flex flex-col gap-6">
          {/* Checklist de certidões */}
          <section className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-surface-container-high gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">fact_check</span>
                </div>
                <div>
                  <h2 className="text-[20px] font-headline-md font-bold text-on-surface">Checklist de Certidões Negativas</h2>
                  <p className="text-label-sm font-label-sm text-on-surface-variant">Conformidade com o edital{concurso?.orgao ? ` do ${concurso.orgao}` : ''}</p>
                </div>
              </div>
              {considerados.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-1 rounded-full text-label-sm font-label-sm bg-secondary-container text-on-secondary-container">{nOk} {nOk === 1 ? 'Validada' : 'Validadas'}</span>
                  <span className="px-2.5 py-1 rounded-full text-label-sm font-label-sm bg-primary-container text-on-primary-container">{nPend} {nPend === 1 ? 'Pendente' : 'Pendentes'}</span>
                  <span className="px-2.5 py-1 rounded-full text-label-sm font-label-sm bg-error-container text-on-error-container">{nErro} {nErro === 1 ? 'Expirada' : 'Expiradas'}</span>
                </div>
              )}
            </div>
            <div className="mt-5 space-y-3.5">
              {itens.length === 0 && (
                <p className="text-sm text-on-surface-variant text-center py-6">Nenhuma certidão cadastrada. Use o formulário ao lado com as certidões que o edital exige.</p>
              )}
              {itens.map((item) => {
                const s = situacaoCertidao(item, dataRef, hoje);
                const idade = item.data_emissao ? -diasEntreHojeE(item.data_emissao) : null;
                const caixa = s.tom === 'erro' ? 'bg-error-container/30 border-error/30 hover:border-error'
                  : s.tom === 'pendente' ? 'bg-primary-container/25 border-primary/30 hover:border-primary'
                  : 'bg-surface-container-low border-surface-container-high hover:border-outline-variant';
                const detalhes = [
                  item.local,
                  item.descricao,
                  s.tom === 'erro' && idade != null && validadeDias ? `Emitida há ${idade} dias (limite de ${validadeDias} dias)` : item.data_emissao ? `Emissão: ${formatDate(item.data_emissao)}` : null,
                  s.tom !== 'erro' && item.data_validade ? `Válida até ${formatDate(item.data_validade)}` : null,
                ].filter(Boolean).join(' • ');
                return (
                  <div key={item.id} className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${caixa} ${editandoId === item.id ? 'ring-2 ring-primary' : ''}`}>
                    <button type="button" onClick={() => editar(item)} className="flex items-start gap-3 text-left min-w-0" title="Editar certidão">
                      <span className={`material-symbols-outlined mt-1 text-[22px] shrink-0 ${s.tom === 'ok' ? 'text-secondary' : s.tom === 'erro' ? 'text-error' : s.tom === 'pendente' ? 'text-primary' : 'text-outline'}`}>
                        {s.tom === 'ok' ? 'check_circle' : s.tom === 'erro' ? 'history_toggle_off' : s.tom === 'pendente' ? 'pending' : 'block'}
                      </span>
                      <div className="min-w-0">
                        <h3 className={`font-headline-md text-[16px] font-bold ${s.tom === 'erro' ? 'text-error' : 'text-on-surface'} ${item.status === 'nao_aplica' ? 'line-through text-outline' : ''}`}>{item.nome}</h3>
                        {detalhes && <p className="text-label-sm font-label-sm text-on-surface-variant">{detalhes}</p>}
                        {s.tom === 'ok' && item.codigo_validacao && <span className="inline-block mt-1 text-label-sm font-label-sm text-secondary font-bold">Chave: {item.codigo_validacao}</span>}
                        {s.tom === 'erro' && <span className="inline-block mt-1 text-label-sm font-label-sm text-error font-semibold">Atenção: necessário reemitir antes da entrega!</span>}
                        {s.tom === 'pendente' && item.data_agendada && <span className="inline-block mt-1 text-label-sm font-label-sm text-primary font-semibold">Previsão de retirada: {formatDate(item.data_agendada)}</span>}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                      <span className={`px-3 py-1 rounded-full text-label-sm font-label-sm font-bold flex items-center gap-1 ${s.tom === 'ok' ? 'bg-secondary-container text-on-secondary-container' : s.tom === 'erro' ? 'bg-error text-on-error' : s.tom === 'pendente' ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-highest text-outline'}`}>
                        <span className="material-symbols-outlined text-[14px]">{s.tom === 'ok' ? 'check' : s.tom === 'erro' ? 'warning' : s.tom === 'pendente' ? 'hourglass_top' : 'block'}</span> {s.label}
                      </span>
                      {s.tom === 'ok' && item.arquivo_url && (
                        <a href={item.arquivo_url} target="_blank" rel="noreferrer" className="p-2 rounded-full hover:bg-surface-container text-on-surface-variant" title="Visualizar PDF">
                          <span className="material-symbols-outlined text-[20px]">visibility</span>
                        </a>
                      )}
                      {s.tom === 'erro' && (
                        <button type="button" onClick={() => editar(item, true)} className="tactile-bounce px-3 py-1.5 rounded-full bg-surface-container-lowest text-primary font-bold text-label-sm font-label-sm border border-outline-variant hover:bg-primary-container">Reemitir</button>
                      )}
                      {s.tom === 'pendente' && (
                        <button type="button" onClick={() => editar(item)} className="tactile-bounce px-3 py-1.5 rounded-full bg-primary text-on-primary font-bold text-label-sm font-label-sm shadow-sm">Anexar</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* FIC */}
          <section className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-surface-container-high gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[20px]">badge</span>
                </div>
                <div>
                  <h2 className="text-[20px] font-headline-md font-bold text-on-surface">Ficha de Informações Confidenciais (FIC)</h2>
                  <p className="text-label-sm font-label-sm text-on-surface-variant">Seus dados biográficos — valem para todos os concursos</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-3 py-1 rounded-full text-label-sm font-label-sm font-bold flex items-center gap-1 ${pctFic === 100 ? 'bg-secondary-container text-on-secondary-container' : 'bg-primary-container text-on-primary-container'}`}>
                  <span className="material-symbols-outlined text-[16px]">{pctFic === 100 ? 'task_alt' : 'pending'}</span> Status: {pctFic}% preenchido
                </span>
                <button type="button" onClick={() => abrirFic()} className="px-3 py-1 rounded-full bg-surface-container-low text-primary text-label-sm font-label-sm font-bold hover:bg-surface-container transition-colors">Editar FIC</button>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {ORDEM_FIC.map((secao) => {
                const cfg = SECOES_FIC[secao];
                const regs = ficPorSecao(secao);
                const confirmados = regs.filter((r) => r.confirmado).length;
                return (
                  <div key={secao} className="p-4 rounded-2xl bg-surface-container-low border border-surface-container-high">
                    <div className="flex items-center gap-2 text-primary font-bold text-[16px] mb-2">
                      <span className="material-symbols-outlined text-[20px]">{cfg.icone}</span>
                      <span>{cfg.titulo}</span>
                    </div>
                    {regs.length === 0 ? (
                      <button type="button" onClick={() => abrirFic(secao)} className="text-label-sm font-label-sm text-on-surface-variant hover:text-primary">+ Adicionar</button>
                    ) : secao === 'veiculo' ? (
                      <div className="space-y-1.5 text-label-sm font-label-sm text-on-surface-variant">
                        {regs.map((r, i) => (
                          <div key={r.id} className={`flex justify-between items-center gap-2 py-1 ${i < regs.length - 1 ? 'border-b border-surface-container-high' : ''}`}>
                            <span>{r.titulo}:</span>
                            <span className={`font-bold text-right ${r.confirmado ? 'text-secondary' : 'text-on-surface'}`}>{r.detalhe || '—'}</span>
                          </div>
                        ))}
                      </div>
                    ) : secao === 'referencia' ? (
                      <div className="space-y-2 text-label-sm font-label-sm">
                        {regs.map((r) => (
                          <div key={r.id} className="p-2 rounded-xl bg-surface-container-lowest flex justify-between items-center gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-on-surface">{r.titulo}</span>
                              {r.detalhe && <p className="text-on-surface-variant">{r.detalhe}</p>}
                            </div>
                            <span className={`font-bold text-[11px] px-2 py-0.5 rounded-full shrink-0 ${r.confirmado ? 'text-secondary bg-secondary-container' : 'text-primary bg-primary-container'}`}>{r.confirmado ? 'Confirmado' : 'A confirmar'}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <ul className="space-y-2">
                          {regs.map((r) => (
                            <li key={r.id} className="flex items-start gap-2 text-label-sm font-label-sm text-on-surface-variant">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                              <span>{r.periodo && <strong>{r.periodo}: </strong>}{r.titulo}{r.detalhe ? ` (${r.detalhe})` : ''}</span>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-3 text-label-sm font-label-sm text-secondary font-bold flex items-center gap-1">
                          <span className="material-symbols-outlined text-[16px]">check_circle</span>
                          {secao === 'residencia'
                            ? `${confirmados} de ${regs.length} ${regs.length === 1 ? 'residência comprovada' : 'residências comprovadas'}`
                            : `${regs.length} ${regs.length === 1 ? 'ocupação registrada' : 'ocupações registradas'}`}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Coluna direita */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <section ref={formRef} className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 lg:sticky lg:top-28 scroll-mt-28`}>
            <div className="flex items-center gap-2.5 pb-4 border-b border-surface-container-high mb-5">
              <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[18px]">cloud_upload</span>
              </div>
              <div>
                <h2 className="text-[18px] font-headline-md font-bold text-on-surface">{editandoId ? 'Atualizar Certidão' : 'Anexar Nova Certidão'}</h2>
                <p className="text-label-sm font-label-sm text-on-surface-variant">{validadeDias ? `Validade calculada pela regra de ${validadeDias} dias` : 'Registre emissão, validade e o arquivo'}</p>
              </div>
            </div>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Certidão / Documento <span className="text-error">*</span></label>
                <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} className={CAMPO} placeholder="Ex: Certidão Negativa Criminal (1º e 2º graus)" type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Órgão Emissor / Esfera da Certidão</label>
                <input list="orgaos-certidao" value={orgao} onChange={(e) => setOrgao(e.target.value)} className={CAMPO} placeholder="Selecione ou digite o órgão..." type="text" />
                <datalist id="orgaos-certidao">
                  {ORGAOS_SUGERIDOS.map((o) => <option key={o} value={o} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Abrangência (opcional)</label>
                <input value={abrangencia} onChange={(e) => setAbrangencia(e.target.value)} className={CAMPO} placeholder="Ex: Cíveis e criminais, 1º e 2º graus" type="text" />
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Código / Chave de Validação Eletrônica</label>
                <input value={codigo} onChange={(e) => setCodigo(e.target.value)} className={CAMPO} placeholder="Ex: 8A4B-91CF-E412-0071" type="text" />
                <span className="text-[11px] text-on-surface-variant mt-1 block">Código de autenticidade presente no rodapé do documento oficial.</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Data de Emissão</label>
                  <input value={emissao} onChange={(e) => aoMudarEmissao(e.target.value)} className={`${CAMPO} px-2.5`} type="date" />
                </div>
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Limite de Validade</label>
                  <input value={validade} onChange={(e) => setValidade(e.target.value)} className={`${CAMPO} px-2.5`} type="date" />
                </div>
              </div>
              {!emissao && (
                <div>
                  <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Previsão de retirada (se ainda não emitida)</label>
                  <input value={retirada} onChange={(e) => setRetirada(e.target.value)} className={CAMPO} type="date" />
                </div>
              )}
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Situação</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as StatusChecklistItem)} className={CAMPO}>
                  <option value="pendente">Pendente de emissão</option>
                  <option value="concluido">Emitida</option>
                  <option value="expirado">Expirada</option>
                  <option value="nao_aplica">Não se aplica</option>
                </select>
              </div>
              <div>
                <label className="block text-label-sm font-label-sm text-on-surface mb-1.5">Upload do PDF do Documento</label>
                <label className="block border-2 border-dashed border-outline-variant rounded-[1.5rem] p-4 text-center hover:border-primary transition-colors bg-surface-container-low/50 cursor-pointer">
                  <span className="material-symbols-outlined text-[32px] text-primary mb-1">upload_file</span>
                  <p className="text-label-sm font-label-sm text-on-surface font-bold break-all">{arquivo ? arquivo.name : arquivoAtual ? 'PDF anexado — clique para trocar' : 'Selecione o arquivo PDF'}</p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5">PDF ou imagem até 15MB</p>
                  <span className="mt-2 text-label-sm font-label-sm px-3 py-1 bg-surface-container-lowest text-primary rounded-full border border-primary/30 inline-block">Procurar arquivo</span>
                  <input ref={arquivoRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setArquivo(e.target.files?.[0] || null)} />
                </label>
              </div>
              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <button type="submit" disabled={!nome.trim() || salvando} className="tactile-bounce flex-1 bg-primary text-on-primary font-bold py-2.5 rounded-full text-label-sm font-label-sm shadow-sm hover:opacity-95 flex items-center justify-center gap-1.5 disabled:opacity-50">
                  <span className="material-symbols-outlined text-[18px]">save</span> {salvando ? 'Salvando...' : 'Salvar no Dossiê'}
                </button>
                <button type="button" onClick={limparForm} className="tactile-bounce px-4 py-2.5 bg-surface-container text-on-surface-variant hover:text-on-surface font-bold rounded-full text-label-sm font-label-sm">Cancelar</button>
              </div>
              {editandoId && (
                <button type="button" onClick={excluir} className="w-full py-2 rounded-full text-error hover:bg-error-container/40 text-xs font-bold flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-sm">delete</span> Excluir do dossiê
                </button>
              )}
            </form>
          </section>

          {/* Dica (sem mascote) */}
          <section className={`${CARD} bg-primary-container/40 rounded-[2rem] p-5 border-primary/20`}>
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-md">
                <span className="material-symbols-outlined text-[26px]">tips_and_updates</span>
              </div>
              <div>
                <div className="text-primary font-bold text-[16px]">Dica</div>
                <p className="mt-1 text-on-surface-variant text-[14px] leading-relaxed">{dica}</p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Modal: regras do edital */}
      {modalRegras && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalRegras(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-lg">Regras do edital — {nomeDaFase(fase)}</h3>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Caráter da fase</label>
              <select value={rCarater || ''} onChange={(e) => setRCarater((e.target.value || null) as EtapaConfig['carater'])} className={CAMPO}>
                <option value="">Não informado</option>
                <option value="eliminatorio">Eliminatório (Recomendado / Contraindicado)</option>
                <option value="classificatorio">Classificatório</option>
                <option value="eliminatorio_classificatorio">Eliminatório e Classificatório</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Entrega do dossiê</label>
                <input type="date" value={rEntrega} onChange={(e) => setREntrega(e.target.value)} className={CAMPO} />
              </div>
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Validade das certidões (dias)</label>
                <input inputMode="numeric" value={rValidade} onChange={(e) => setRValidade(e.target.value.replace(/\D/g, ''))} placeholder="Ex: 30" className={CAMPO} />
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Texto do edital</label>
              <textarea value={rAviso} onChange={(e) => setRAviso(e.target.value)} rows={4} placeholder="Ex: certidões emitidas com no máximo 30 dias de antecedência da entrega..." className={`${CAMPO} resize-none`} />
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Modelo oficial da FIC (para o botão &quot;Baixar&quot;)</label>
              <input type="file" accept="application/pdf,.doc,.docx,image/*" onChange={(e) => setRModelo(e.target.files?.[0] || null)} className="text-xs w-full" />
              {config?.modelo_url && !rModelo && <a href={config.modelo_url} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Modelo atual</a>}
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalRegras(false)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={salvarRegras} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar regras'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: editar FIC */}
      {modalFic && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalFic(false)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div>
              <h3 className="font-bold text-lg">Ficha de Informações Confidenciais</h3>
              <p className="text-xs text-on-surface-variant">Seus dados ficam só com você e servem para todos os concursos.</p>
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {ORDEM_FIC.map((s) => (
                <button key={s} type="button" onClick={() => { setAbaFic(s); limparFic(); }} className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 ${abaFic === s ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'}`}>
                  <span className="material-symbols-outlined text-sm">{SECOES_FIC[s].icone}</span> {SECOES_FIC[s].titulo.split(' (')[0].split(' &')[0]} ({ficPorSecao(s).length})
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              {ficPorSecao(abaFic).map((r) => (
                <div key={r.id} className={`flex items-center justify-between gap-2 p-2.5 rounded-xl ${ficEditId === r.id ? 'bg-primary-container/40' : 'bg-surface-container-low'}`}>
                  <button type="button" onClick={() => editarFic(r)} className="text-left text-sm min-w-0">
                    <span className="font-bold">{r.periodo ? `${r.periodo}: ` : ''}{r.titulo}</span>
                    {r.detalhe && <span className="text-on-surface-variant"> — {r.detalhe}</span>}
                    {r.confirmado && <span className="material-symbols-outlined text-secondary text-sm align-middle ml-1">check_circle</span>}
                  </button>
                  <button type="button" onClick={() => removerFic(r)} className="w-7 h-7 rounded-full flex items-center justify-center text-outline hover:text-error shrink-0" title="Excluir">
                    <span className="material-symbols-outlined text-sm">delete</span>
                  </button>
                </div>
              ))}
            </div>
            <div className="space-y-3 pt-2 border-t border-surface-container">
              <p className="text-xs font-bold text-outline uppercase">{ficEditId ? 'Editar registro' : 'Novo registro'}</p>
              {secaoAtual.usaPeriodo && (
                <input value={ficPeriodo} onChange={(e) => setFicPeriodo(e.target.value)} placeholder="Período (ex.: 2022 - Hoje)" className={CAMPO} />
              )}
              <input value={ficTitulo} onChange={(e) => setFicTitulo(e.target.value)} placeholder={secaoAtual.rotuloTitulo} className={CAMPO} />
              <input value={ficDetalhe} onChange={(e) => setFicDetalhe(e.target.value)} placeholder={secaoAtual.rotuloDetalhe} className={CAMPO} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={ficConfirmado} onChange={(e) => setFicConfirmado(e.target.checked)} className="rounded text-primary" /> {secaoAtual.rotuloConfirmado}
              </label>
              <div className="flex gap-2">
                {ficEditId && <button type="button" onClick={limparFic} className="px-4 py-2 rounded-full bg-surface-container text-sm font-bold">Cancelar</button>}
                <button type="button" onClick={salvarFic} disabled={!ficTitulo.trim() || salvando} className="flex-1 py-2 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{salvando ? 'Salvando...' : ficEditId ? 'Salvar alteração' : 'Adicionar'}</button>
              </div>
            </div>
            <button type="button" onClick={() => setModalFic(false)} className="w-full py-2 rounded-full bg-surface-container text-on-surface text-sm font-bold">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
}
