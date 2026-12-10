'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, getFases,
  getChecklistItems, createChecklistItem, updateChecklistItem, deleteChecklistItem,
  getEtapaConfig, salvarEtapaConfig,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import type { Fase, Cargo, Concurso, ChecklistItem, EtapaConfig, StatusChecklistItem } from '@/types/estudo';
import { formatDate, diasEntreHojeE, somarDiasISO } from '@/lib/utils/format';

/** Exames Médicos, Clínicos e Odontológicos — redesenho do Stitch em
 *  28/set/2026. Tudo vem do banco: exames por categoria
 *  (estudo_fase_checklist_item, agora com descrição, clínica, data
 *  agendada e data de emissão do laudo) e as regras gerais da etapa
 *  (estudo_fase_etapa_config: caráter, aviso do edital, entrega dos
 *  laudos e validade em dias). Progresso e "situação prevista" são
 *  calculados dos itens. */

const CARD = 'border border-surface-container-high shadow-[0_16px_36px_-10px_rgba(122,83,101,0.07)]';
const CAMPO = 'w-full bg-surface-container-low border-0 focus:ring-2 focus:ring-primary rounded-2xl px-3 py-2 text-sm text-on-surface';

const CATEGORIAS_SUGERIDAS = [
  'Exames Laboratoriais de Sangue e Urina',
  'Exame Toxicológico de Larga Janela de Detecção',
  'Exames Cardiológicos Especializados',
  'Exames Oftalmológicos e Otorrinolaringológicos',
  'Exames de Imagem / Radiológicos',
  'Avaliação Odontológica',
];

const CARATER_LABEL: Record<NonNullable<EtapaConfig['carater']>, string> = {
  eliminatorio: 'Caráter Eliminatório (Apto ou Inapto)',
  classificatorio: 'Caráter Classificatório',
  eliminatorio_classificatorio: 'Caráter Eliminatório e Classificatório',
};

const CORES_ICONE = [
  'bg-primary-container text-primary',
  'bg-secondary-container text-secondary',
  'bg-tertiary-container text-on-tertiary-container',
];

function iconeCategoria(nome: string): string {
  const n = nome.toLowerCase();
  if (n.includes('laborat') || n.includes('sangue') || n.includes('urina')) return 'biotech';
  if (n.includes('toxic')) return 'science';
  if (n.includes('cardi')) return 'ecg_heart';
  if (n.includes('oftalm') || n.includes('otorrino') || n.includes('visual') || n.includes('audi')) return 'visibility';
  if (n.includes('imagem') || n.includes('radio') || n.includes('raio')) return 'radiology';
  if (n.includes('odonto') || n.includes('dent')) return 'dentistry';
  if (n.includes('psiq') || n.includes('neuro')) return 'neurology';
  return 'medical_services';
}

function nomeDaFase(fase: Fase | null): string {
  const t = (fase?.tipo_fase || '').replace(/_/g, ' ').trim();
  if (!t || t.toLowerCase() === 'exames') return 'Exames Médicos';
  return t;
}

type Situacao = { label: string; cor: string; ok: boolean };

/** Situação de um item considerando a data de referência (entrega dos
 *  laudos ou, sem ela, a data da fase): laudo que vence antes dela
 *  não conta como pronto. */
function situacaoItem(item: ChecklistItem, dataRef: string | null): Situacao {
  if (item.status === 'nao_aplica') return { label: 'Não se aplica', cor: 'text-outline bg-surface-container-highest', ok: false };
  if (item.status === 'expirado') return { label: 'Expirado', cor: 'text-error bg-error-container', ok: false };
  if (item.status === 'concluido') {
    if (item.data_validade && dataRef && item.data_validade < dataRef) return { label: 'Vence antes da entrega', cor: 'text-error bg-error-container', ok: false };
    return { label: item.arquivo_url ? 'Laudo OK' : 'Concluído', cor: 'text-secondary bg-secondary-container', ok: true };
  }
  if (item.data_agendada) return { label: `Agendado ${formatDate(item.data_agendada).slice(0, 5)}`, cor: 'text-primary bg-primary-container', ok: false };
  return { label: 'Pendente', cor: 'text-error bg-error-container', ok: false };
}

export default function ExamesMedicosPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [posicao, setPosicao] = useState<number | null>(null);
  const [itens, setItens] = useState<ChecklistItem[]>([]);
  const [config, setConfig] = useState<EtapaConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // Formulário lateral
  const formRef = useRef<HTMLDivElement>(null);
  const nomeRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState(CATEGORIAS_SUGERIDAS[0]);
  const [categoriaNova, setCategoriaNova] = useState('');
  const [descricao, setDescricao] = useState('');
  const [local, setLocal] = useState('');
  const [dataLaudo, setDataLaudo] = useState('');
  const [dataAgendada, setDataAgendada] = useState('');
  const [status, setStatus] = useState<StatusChecklistItem>('pendente');
  const [observacao, setObservacao] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [arquivoAtual, setArquivoAtual] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  // Regras do edital (modal)
  const [modalRegras, setModalRegras] = useState(false);
  const [rCarater, setRCarater] = useState<EtapaConfig['carater']>(null);
  const [rAviso, setRAviso] = useState('');
  const [rEntrega, setREntrega] = useState('');
  const [rValidade, setRValidade] = useState('');

  const carregarItens = useCallback(async () => {
    setItens(await getChecklistItems(params.faseId));
  }, [params.faseId]);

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
      await carregarItens();
      setLoading(false);
    }
    carregar();
  }, [params.faseId, params.cargoId, carregarItens]);

  const validadeDias = config?.validade_dias || null;

  function limparForm() {
    setEditandoId(null); setNome(''); setCategoria(CATEGORIAS_SUGERIDAS[0]); setCategoriaNova('');
    setDescricao(''); setLocal(''); setDataLaudo(''); setDataAgendada(''); setStatus('pendente');
    setObservacao(''); setArquivo(null); setArquivoAtual(null);
    if (arquivoRef.current) arquivoRef.current.value = '';
  }

  function focarForm() {
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => nomeRef.current?.focus(), 300);
  }

  function novoExame(cat?: string) {
    limparForm();
    if (cat) setCategoria(cat);
    focarForm();
  }

  function editar(item: ChecklistItem) {
    setEditandoId(item.id);
    setNome(item.nome);
    setCategoria(item.categoria || CATEGORIAS_SUGERIDAS[0]);
    setCategoriaNova('');
    setDescricao(item.descricao || '');
    setLocal(item.local || '');
    setDataLaudo((validadeDias ? item.data_emissao : item.data_validade) || '');
    setDataAgendada(item.data_agendada || '');
    setStatus(item.status);
    setObservacao(item.observacao || '');
    setArquivo(null);
    setArquivoAtual(item.arquivo_url);
    if (arquivoRef.current) arquivoRef.current.value = '';
    focarForm();
  }

  async function salvar() {
    if (!nome.trim()) return;
    if (arquivo && arquivo.size > 15 * 1024 * 1024) {
      alert('O PDF passa de 15 MB. Reduza o arquivo e tente de novo.');
      return;
    }
    setSalvando(true);
    try {
      const url = arquivo ? await uploadEstudoArquivo(arquivo, 'checklist') : arquivoAtual;
      const cat = categoria === '__nova__' ? (categoriaNova.trim() || null) : categoria;
      const dados = {
        nome: nome.trim(),
        categoria: cat,
        descricao: descricao.trim() || null,
        local: local.trim() || null,
        data_agendada: dataAgendada || null,
        data_emissao: validadeDias ? (dataLaudo || null) : null,
        data_validade: validadeDias ? (dataLaudo ? somarDiasISO(dataLaudo, validadeDias) : null) : (dataLaudo || null),
        observacao: observacao.trim() || null,
        arquivo_url: url,
        // Anexar o laudo de um item pendente já o marca como concluído.
        status: arquivo && status === 'pendente' ? 'concluido' as StatusChecklistItem : status,
      };
      if (editandoId) await updateChecklistItem(editandoId, dados);
      else await createChecklistItem({ fase_id: params.faseId, ...dados });
      limparForm();
      await carregarItens();
    } catch (err) {
      console.error('Erro ao salvar exame:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    if (!editandoId) return;
    const item = itens.find((i) => i.id === editandoId);
    if (!confirm(`Excluir "${item?.nome || 'este exame'}" do checklist?`)) return;
    if (await deleteChecklistItem(editandoId)) {
      limparForm();
      await carregarItens();
    } else {
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    }
  }

  async function alternar(item: ChecklistItem) {
    try {
      await updateChecklistItem(item.id, { status: item.status === 'concluido' ? 'pendente' : 'concluido' });
      await carregarItens();
    } catch (err) {
      console.error('Erro ao marcar exame:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    }
  }

  function abrirRegras() {
    setRCarater(config?.carater || null);
    setRAviso(config?.aviso_edital || '');
    setREntrega(config?.data_entrega || '');
    setRValidade(config?.validade_dias ? String(config.validade_dias) : '');
    setModalRegras(true);
  }

  async function salvarRegras() {
    setSalvando(true);
    try {
      const dias = parseInt(rValidade, 10);
      const cfg = await salvarEtapaConfig(params.faseId, {
        carater: rCarater,
        aviso_edital: rAviso.trim() || null,
        data_entrega: rEntrega || null,
        validade_dias: Number.isFinite(dias) && dias > 0 ? dias : null,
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

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const faseLabel = `${posicao ? `Fase ${posicao}: ` : ''}${nomeDaFase(fase)}`;
  const orgao = concurso?.orgao || '';
  const dataRef = config?.data_entrega || fase?.data_fase || null;

  // Categorias na ordem em que aparecem
  const categorias: string[] = [];
  for (const it of itens) {
    const c = it.categoria || 'Outros exames';
    if (!categorias.includes(c)) categorias.push(c);
  }
  const opcoesCategoria = Array.from(new Set([...categorias.filter((c) => c !== 'Outros exames'), ...CATEGORIAS_SUGERIDAS]));

  const considerados = itens.filter((i) => i.status !== 'nao_aplica');
  const prontos = considerados.filter((i) => situacaoItem(i, dataRef).ok).length;
  const pct = considerados.length ? Math.round((prontos / considerados.length) * 100) : 0;
  const comProblema = considerados.filter((i) => ['Expirado', 'Vence antes da entrega'].includes(situacaoItem(i, dataRef).label)).length;

  let situacao = 'Cadastre os exames';
  if (considerados.length > 0) {
    if (comProblema > 0) situacao = `${comProblema} ${comProblema === 1 ? 'laudo precisa' : 'laudos precisam'} ser refeito${comProblema === 1 ? '' : 's'}`;
    else if (prontos === considerados.length) situacao = 'Pronto para Inspeção';
    else situacao = `Faltam ${considerados.length - prontos} ${considerados.length - prontos === 1 ? 'item' : 'itens'}`;
  }

  // Dica calculada pelas regras e datas reais
  let dica = 'Digitalize os laudos originais (coloridos e legíveis) assim que saírem, para não acumular tudo na semana da entrega.';
  if (validadeDias && dataRef) {
    const inicio = somarDiasISO(dataRef, -validadeDias);
    const dias = diasEntreHojeE(inicio);
    dica = dias > 0
      ? `Os laudos valem ${validadeDias} dias. Para estarem válidos em ${formatDate(dataRef)}, faça os exames a partir de ${formatDate(inicio)} — antes disso eles vencem.`
      : `Os laudos valem ${validadeDias} dias: exames feitos desde ${formatDate(inicio)} já servem para a entrega de ${formatDate(dataRef)}.`;
  }

  function exportarPdf() {
    const janela = window.open('', '_blank');
    if (!janela) {
      alert('O navegador bloqueou a nova janela. Libere pop-ups para exportar.');
      return;
    }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const blocos = categorias.map((cat) => {
      const linhas = itens.filter((i) => (i.categoria || 'Outros exames') === cat).map((i) => {
        const s = situacaoItem(i, dataRef);
        return `<tr><td>${s.ok ? '☑' : '☐'}</td><td>${esc(i.nome)}${i.descricao ? `<br><small>${esc(i.descricao)}</small>` : ''}</td><td>${esc(i.local || '')}</td><td>${i.data_validade ? formatDate(i.data_validade) : ''}</td><td>${esc(s.label)}</td></tr>`;
      }).join('');
      return `<h2>${esc(cat)}</h2><table><thead><tr><th></th><th>Exame</th><th>Clínica / Laboratório</th><th>Validade</th><th>Situação</th></tr></thead><tbody>${linhas}</tbody></table>`;
    }).join('');
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Checklist — ${esc(faseLabel)}</title><style>
      body{font-family:Arial,sans-serif;color:#1b1c1b;margin:32px;font-size:12px}h1{font-size:18px;margin:0}h2{font-size:14px;margin:20px 0 6px;color:#7a5365}
      p{margin:4px 0;color:#4f4448}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #e4e2e0;padding:6px 4px;text-align:left;vertical-align:top}th{font-size:11px;color:#817478}small{color:#817478}
    </style></head><body><h1>${esc(faseLabel)}</h1><p>${esc(concurso?.nome || '')} · ${esc(cargo?.nome_cargo || '')}</p>
    <p>Progresso: ${prontos} de ${considerados.length} itens (${pct}%)${dataRef ? ` · Entrega: ${formatDate(dataRef)}` : ''}</p>
    ${config?.aviso_edital ? `<p><strong>Edital:</strong> ${esc(config.aviso_edital)}</p>` : ''}${blocos || '<p>Nenhum exame cadastrado.</p>'}</body></html>`);
    janela.document.close();
    janela.focus();
    setTimeout(() => janela.print(), 300);
  }

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 flex flex-col gap-4">
      {/* Trilha + ações */}
      <section className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-2 border-b border-surface-container-high">
        <div className="flex items-center flex-wrap gap-2 text-label-sm font-label-sm text-on-surface-variant">
          <Link href="/estudo" className="hover:text-primary">Concursos</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={base} className="hover:text-primary">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <Link href={`${base}/fases/${params.faseId}`} className="text-primary font-bold hover:underline">{faseLabel}</Link>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Link href={base} className="tactile-bounce inline-flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container text-on-surface-variant hover:text-primary text-label-sm font-label-sm">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao Cargo
          </Link>
          <button type="button" onClick={() => novoExame()} className="tactile-bounce inline-flex items-center gap-2 px-5 py-2 rounded-full bg-primary text-on-primary text-label-sm font-label-sm shadow-sm">
            <span className="material-symbols-outlined text-base">add</span> Adicionar Exame / Laudo
          </button>
          <button type="button" onClick={exportarPdf} disabled={itens.length === 0} className="tactile-bounce inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container text-label-sm font-label-sm disabled:opacity-50">
            <span className="material-symbols-outlined text-base">picture_as_pdf</span> Exportar Checklist em PDF
          </button>
        </div>
      </section>

      {/* Hero da fase */}
      <section className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 md:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 relative overflow-hidden`}>
        <div className="flex-1 space-y-3 z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-container text-on-primary-container font-label-sm text-label-sm">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span>{faseLabel} — {config?.carater ? CARATER_LABEL[config.carater] : 'caráter não informado'}</span>
          </div>
          <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-primary tracking-tight">Inspeção de Saúde &amp; Laudos Médicos</h1>
          <p className="text-body-md font-body-md text-on-surface-variant max-w-3xl">
            Controle de prazos, validade dos laudos e exigências de cada exame conforme o edital{orgao ? ` do ${orgao}` : ''}.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-surface-container-low text-secondary font-label-sm text-label-sm">
              <span className="material-symbols-outlined text-base">calendar_month</span>
              <span>{config?.data_entrega ? 'Entrega dos Laudos' : 'Data da Fase'}: <strong>{dataRef ? formatDate(dataRef) : 'a definir'}</strong></span>
            </div>
            <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-tertiary-container text-on-tertiary-container font-label-sm text-label-sm">
              <span className="material-symbols-outlined text-base">donut_large</span>
              <span>Progresso Geral: <strong>{prontos} de {considerados.length} itens concluídos</strong> ({pct}%)</span>
            </div>
          </div>
        </div>
        <div className="w-full lg:w-72 bg-surface-container-low rounded-2xl p-5 border border-surface-container flex flex-col items-center justify-center text-center gap-3 shrink-0">
          <div className="w-16 h-16 rounded-full bg-secondary-fixed flex items-center justify-center text-secondary shadow-sm">
            <span className="material-symbols-outlined text-3xl">{comProblema > 0 ? 'report' : 'verified_user'}</span>
          </div>
          <div>
            <span className="text-label-sm font-label-sm text-secondary">Situação Médica Prevista</span>
            <h4 className="text-headline-md font-headline-md text-on-surface">{situacao}</h4>
          </div>
          <div className="w-full bg-surface-container-highest rounded-full h-2 overflow-hidden">
            <div className="bg-secondary h-full rounded-full transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </section>

      {/* Aviso do edital */}
      <section className="bg-secondary-fixed/40 border border-secondary-fixed rounded-2xl p-5 flex items-start gap-4">
        <div className="p-2 bg-surface-container-lowest rounded-full text-secondary shadow-sm mt-0.5 shrink-0">
          <span className="material-symbols-outlined text-xl">priority_high</span>
        </div>
        <div className="space-y-1 flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="font-headline-md text-sm font-bold text-secondary tracking-tight">Aviso Importante do Edital (Validade &amp; Autenticidade)</h3>
            <button type="button" onClick={abrirRegras} className="text-xs font-bold text-secondary hover:underline flex items-center gap-1">
              <span className="material-symbols-outlined text-sm">edit</span> Editar regras
            </button>
          </div>
          {config?.aviso_edital ? (
            <p className="font-body-md text-sm text-on-surface-variant whitespace-pre-line">{config.aviso_edital}</p>
          ) : (
            <p className="font-body-md text-sm text-on-surface-variant">Ainda não cadastrado. Registre aqui o que o edital exige dos laudos (assinatura, CRM, prazo de emissão) — e a validade em dias, para o sistema avisar quando um laudo vencer.</p>
          )}
          {validadeDias && <p className="text-xs font-bold text-secondary">Validade dos laudos: {validadeDias} dias</p>}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Categorias */}
        <div className="lg:col-span-8 space-y-6">
          {categorias.length === 0 && (
            <article className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-8 text-center space-y-3`}>
              <span className="material-symbols-outlined text-4xl text-outline-variant">medical_information</span>
              <p className="text-sm text-on-surface-variant">Nenhum exame cadastrado ainda. Use o formulário ao lado com os exames que o edital exige.</p>
            </article>
          )}
          {categorias.map((cat, ci) => {
            const doGrupo = itens.filter((i) => (i.categoria || 'Outros exames') === cat);
            const validos = doGrupo.filter((i) => i.status !== 'nao_aplica');
            const ok = validos.filter((i) => situacaoItem(i, dataRef).ok).length;
            const pctGrupo = validos.length ? Math.round((ok / validos.length) * 100) : 0;
            return (
              <article key={cat} className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6`}>
                <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${CORES_ICONE[ci % CORES_ICONE.length]}`}>
                      <span className="material-symbols-outlined">{iconeCategoria(cat)}</span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-headline-md text-lg md:text-headline-md text-on-surface">{ci + 1}. {cat}</h3>
                      <p className="font-label-sm text-label-sm text-on-surface-variant">
                        Status: {doGrupo.length} {doGrupo.length === 1 ? 'item' : 'itens'} / {ok} providenciado{ok === 1 ? '' : 's'}, {validos.length - ok} pendente{validos.length - ok === 1 ? '' : 's'}
                      </p>
                    </div>
                  </div>
                  <span className={`px-3 py-1 rounded-full font-label-sm text-label-sm ${pctGrupo === 100 ? 'bg-secondary-container text-on-secondary-container' : pctGrupo === 0 ? 'bg-error-container text-on-error-container' : 'bg-primary-fixed text-on-primary-fixed'}`}>
                    {pctGrupo === 100 ? `${ok}/${validos.length} Providenciados` : pctGrupo === 0 ? `Pendente (0/${validos.length})` : `${pctGrupo}% Concluído`}
                  </span>
                </div>
                <div className="w-full bg-surface-container rounded-full h-2 mb-5 overflow-hidden">
                  <div className="bg-primary h-full rounded-full transition-all" style={{ width: `${pctGrupo}%` }} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {doGrupo.map((item) => {
                    const s = situacaoItem(item, dataRef);
                    return (
                      <div key={item.id} className={`flex items-start justify-between gap-2 p-3 rounded-2xl bg-surface-container-low hover:bg-surface-container transition-colors border ${editandoId === item.id ? 'border-primary' : 'border-transparent hover:border-outline-variant'}`}>
                        <div className="flex items-start gap-3 min-w-0">
                          <input type="checkbox" checked={item.status === 'concluido'} onChange={() => alternar(item)} disabled={item.status === 'nao_aplica'} className="mt-0.5 rounded text-primary focus:ring-primary border-outline h-4 w-4 shrink-0 cursor-pointer" aria-label={`Marcar ${item.nome}`} />
                          <button type="button" onClick={() => editar(item)} className="text-left min-w-0" title="Editar exame">
                            <span className={`font-body-md text-sm text-on-surface block ${item.status === 'nao_aplica' ? 'line-through text-outline' : ''}`}>{item.nome}</span>
                            {item.descricao && <span className="text-xs text-on-surface-variant block">{item.descricao}</span>}
                            {(item.local || item.data_validade) && (
                              <span className="text-[11px] text-outline block">
                                {[item.local, item.data_validade && `válido até ${formatDate(item.data_validade)}`].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </button>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.arquivo_url && (
                            <a href={item.arquivo_url} target="_blank" rel="noreferrer" title="Abrir laudo" className="w-6 h-6 rounded-full flex items-center justify-center text-secondary hover:bg-secondary-container">
                              <span className="material-symbols-outlined text-sm">attach_file</span>
                            </a>
                          )}
                          <span className={`text-xs font-label-sm px-2 py-0.5 rounded-full whitespace-nowrap ${s.cor}`}>{s.label}</span>
                        </div>
                      </div>
                    );
                  })}
                  <button type="button" onClick={() => novoExame(cat)} className="flex items-center justify-center gap-1.5 p-3 rounded-2xl border border-dashed border-outline-variant text-xs font-bold text-on-surface-variant hover:text-primary hover:border-primary transition-colors">
                    <span className="material-symbols-outlined text-sm">add</span> Exame nesta categoria
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Formulário lateral */}
        <aside className="lg:col-span-4 space-y-6">
          <div ref={formRef} className={`${CARD} bg-surface-container-lowest rounded-[2rem] p-6 lg:sticky lg:top-28 scroll-mt-28`}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center">
                <span className="material-symbols-outlined">post_add</span>
              </div>
              <div>
                <h3 className="font-headline-md text-lg font-bold text-on-surface">{editandoId ? 'Editar Laudo' : 'Cadastrar Novo Laudo'}</h3>
                <p className="font-label-sm text-xs text-on-surface-variant">{editandoId ? 'Atualize dados, situação ou anexo' : 'Insira exames exigidos, adicionais ou substitutos'}</p>
              </div>
            </div>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); salvar(); }}>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Nome do Exame</label>
                <input ref={nomeRef} value={nome} onChange={(e) => setNome(e.target.value)} className={CAMPO} placeholder="Ex: Ecocardiograma Tridimensional" type="text" />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Categoria / Especialidade</label>
                <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className={CAMPO}>
                  {opcoesCategoria.map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="__nova__">Outra categoria…</option>
                </select>
                {categoria === '__nova__' && (
                  <input value={categoriaNova} onChange={(e) => setCategoriaNova(e.target.value)} className={`${CAMPO} mt-2`} placeholder="Nome da nova categoria" type="text" />
                )}
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Exigência do edital (opcional)</label>
                <input value={descricao} onChange={(e) => setDescricao(e.target.value)} className={CAMPO} placeholder="Ex: Deve atestar ausência de arritmias" type="text" />
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Clínica / Laboratório Credenciado</label>
                <input value={local} onChange={(e) => setLocal(e.target.value)} className={CAMPO} placeholder="Ex: Laboratório Central" type="text" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-sm text-label-sm text-on-surface mb-1">Agendado para</label>
                  <input value={dataAgendada} onChange={(e) => setDataAgendada(e.target.value)} className={CAMPO} type="date" />
                </div>
                <div>
                  <label className="block font-label-sm text-label-sm text-on-surface mb-1">{validadeDias ? 'Emissão do laudo' : 'Validade do laudo'}</label>
                  <input value={dataLaudo} onChange={(e) => setDataLaudo(e.target.value)} className={CAMPO} type="date" />
                </div>
              </div>
              <p className="text-[11px] font-label-sm text-primary -mt-2">
                {validadeDias
                  ? dataLaudo ? `Válido até ${formatDate(somarDiasISO(dataLaudo, validadeDias))} (regra: ${validadeDias} dias).` : `Regra do edital: laudo vale ${validadeDias} dias a partir da emissão.`
                  : 'Cadastre a validade em dias nas regras do edital para o cálculo automático.'}
              </p>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Situação</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as StatusChecklistItem)} className={CAMPO}>
                  <option value="pendente">Pendente / Agendado</option>
                  <option value="concluido">Concluído (laudo em mãos)</option>
                  <option value="expirado">Expirado</option>
                  <option value="nao_aplica">Não se aplica</option>
                </select>
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Anexo do PDF (Laudo Assinado Digitalmente)</label>
                <label className="block border-2 border-dashed border-outline-variant hover:border-primary rounded-2xl p-4 text-center cursor-pointer bg-surface-container-low/50 transition-colors">
                  <span className="material-symbols-outlined text-secondary text-2xl">cloud_upload</span>
                  <p className="font-body-md text-xs text-on-surface mt-1 break-all">{arquivo ? arquivo.name : arquivoAtual ? 'Laudo anexado — clique para trocar' : 'Clique para selecionar o PDF'}</p>
                  <p className="font-label-sm text-[10px] text-outline">Formatos aceitos: PDF ou imagem (máx. 15MB)</p>
                  <input ref={arquivoRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => setArquivo(e.target.files?.[0] || null)} />
                </label>
                {arquivoAtual && !arquivo && <a href={arquivoAtual} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline mt-1 inline-block">Abrir laudo atual</a>}
              </div>
              <div>
                <label className="block font-label-sm text-label-sm text-on-surface mb-1">Notas de Observação Médica</label>
                <textarea value={observacao} onChange={(e) => setObservacao(e.target.value)} className={CAMPO} placeholder="Observações de CRM, carimbo ICP-Brasil ou pendências clínicas..." rows={2} />
              </div>
              <button type="submit" disabled={!nome.trim() || salvando} className="tactile-bounce w-full py-3 bg-primary text-on-primary rounded-full font-label-sm text-label-sm shadow-md flex items-center justify-center gap-2 disabled:opacity-50">
                <span className="material-symbols-outlined text-lg">save</span>
                <span>{salvando ? 'Salvando...' : `Salvar no Checklist${posicao ? ` da Fase ${posicao}` : ''}`}</span>
              </button>
              {editandoId && (
                <div className="flex gap-2">
                  <button type="button" onClick={limparForm} className="flex-1 py-2 rounded-full bg-surface-container-low text-on-surface-variant text-xs font-bold">Cancelar edição</button>
                  <button type="button" onClick={excluir} className="px-4 py-2 rounded-full text-error hover:bg-error-container/40 text-xs font-bold flex items-center gap-1">
                    <span className="material-symbols-outlined text-sm">delete</span> Excluir
                  </button>
                </div>
              )}
            </form>
          </div>

          {/* Dica (sem mascote) */}
          <div className="bg-tertiary-container/50 rounded-[2rem] p-5 border border-tertiary-container flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-surface-container-lowest flex items-center justify-center text-tertiary shadow-sm shrink-0">
              <span className="material-symbols-outlined">tips_and_updates</span>
            </div>
            <div>
              <h4 className="font-headline-md text-sm font-bold text-on-tertiary-container">Dica</h4>
              <p className="font-body-md text-xs text-on-surface-variant">{dica}</p>
            </div>
          </div>
        </aside>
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
                <option value="eliminatorio">Eliminatório (Apto / Inapto)</option>
                <option value="classificatorio">Classificatório</option>
                <option value="eliminatorio_classificatorio">Eliminatório e Classificatório</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Entrega dos laudos</label>
                <input type="date" value={rEntrega} onChange={(e) => setREntrega(e.target.value)} className={CAMPO} />
              </div>
              <div>
                <label className="text-xs text-on-surface-variant block mb-1">Validade do laudo (dias)</label>
                <input inputMode="numeric" value={rValidade} onChange={(e) => setRValidade(e.target.value.replace(/\D/g, ''))} placeholder="Ex: 60" className={CAMPO} />
              </div>
            </div>
            <div>
              <label className="text-xs text-on-surface-variant block mb-1">Aviso do edital (validade e autenticidade)</label>
              <textarea value={rAviso} onChange={(e) => setRAviso(e.target.value)} rows={5} placeholder="Ex: laudos com assinatura do médico, carimbo legível e CRM, emitidos até 60 dias antes da inspeção..." className={`${CAMPO} resize-none`} />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModalRegras(false)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={salvarRegras} disabled={salvando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar regras'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
