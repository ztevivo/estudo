'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getCategoriasTitulo, createCategoriaTitulo, updateCategoriaTitulo, deleteCategoriaTitulo,
  getDocumentosTituloDaFase, createDocumentoTitulo, updateDocumentoTitulo, deleteDocumentoTitulo,
  salvarEtapaConfig, updateFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { useEtapaBase, CARATER_OPCOES, numero, CARD_ETAPA } from '@/components/estudo/etapa/useEtapaBase';
import { ModalCampos } from '@/components/estudo/etapa/ModalCampos';
import { formatDate } from '@/lib/utils/format';
import type { CategoriaTitulo, DocumentoTitulo, EtapaConfig, StatusDocumentoTitulo } from '@/types/estudo';

/** Prova de Títulos & Análise Curricular — deixa de ser protótipo
 *  (redesenho do Stitch em 28/set/2026). Usa o cadastro que já
 *  existia: alíneas com valor unitário e teto (estudo_fase_titulo_
 *  categoria) e documentos com status e pontos (estudo_fase_titulo_
 *  documento). Pontuação homologada e potencial calculados respeitando
 *  o teto de cada alínea. Período de envio = data_inicio → data_fase da
 *  fase; caráter e nota máxima em estudo_fase_etapa_config. */

const fmt = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }));
const parseNum = (t: string) => { const v = parseFloat((t || '').replace(',', '.')); return Number.isFinite(v) ? v : null; };

const STATUS_DOC: Record<StatusDocumentoTitulo, { rot: string; cls: string; icone: string; caixa: string }> = {
  homologado: { rot: 'Homologado', cls: 'bg-secondary-container text-secondary', icone: 'verified', caixa: 'bg-secondary-container/40 text-secondary' },
  pendente: { rot: 'Pendente', cls: 'bg-primary-fixed text-on-primary-fixed-variant', icone: 'schedule', caixa: 'bg-tertiary-container/40 text-tertiary' },
  indeferido: { rot: 'Indeferido', cls: 'bg-error-container text-on-error-container', icone: 'cancel', caixa: 'bg-error-container/40 text-error' },
};

function nomeArquivo(url: string): string {
  try {
    const u = decodeURIComponent(url.split('?')[0].split('/').pop() || 'arquivo');
    return u.replace(/^\d{10,}[-_]/, '');
  } catch { return 'arquivo'; }
}

function pontosDoc(d: DocumentoTitulo, c: CategoriaTitulo): number {
  return d.pontos_atribuidos ?? c.valor_unitario;
}

export default function ProvaDeTitulosPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const { fase, cargo, concurso, posicao, config, setConfig, loading, recarregarFase } = useEtapaBase(params);
  const [categorias, setCategorias] = useState<CategoriaTitulo[]>([]);
  const [docs, setDocs] = useState<Record<string, DocumentoTitulo[]>>({});
  const [modal, setModal] = useState<'categoria' | 'documento' | 'regras' | null>(null);
  const [catEdit, setCatEdit] = useState<CategoriaTitulo | null>(null);
  const [docEdit, setDocEdit] = useState<DocumentoTitulo | null>(null);
  const [catDoc, setCatDoc] = useState<string>('');

  const carregar = useCallback(async () => {
    const [c, d] = await Promise.all([getCategoriasTitulo(params.faseId), getDocumentosTituloDaFase(params.faseId)]);
    setCategorias(c);
    setDocs(d);
  }, [params.faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading || !fase) return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');

  const resumo = categorias.map((c) => {
    const ds = docs[c.id] || [];
    const hom = ds.filter((d) => d.status === 'homologado').reduce((s, d) => s + pontosDoc(d, c), 0);
    const pot = ds.filter((d) => d.status !== 'indeferido').reduce((s, d) => s + pontosDoc(d, c), 0);
    return { c, ds, obtido: Math.min(c.teto_maximo, hom), potencial: Math.min(c.teto_maximo, pot), pendentes: ds.filter((d) => d.status === 'pendente').length };
  });
  const totalDocs = resumo.reduce((s, r) => s + r.ds.length, 0);
  const somaTetos = categorias.reduce((s, c) => s + c.teto_maximo, 0);
  const notaMax = numero(config, 'nota_max') ?? somaTetos;
  const obtido = Math.min(notaMax || Infinity, resumo.reduce((s, r) => s + r.obtido, 0));
  const potencial = Math.min(notaMax || Infinity, resumo.reduce((s, r) => s + r.potencial, 0));
  const nHom = resumo.reduce((s, r) => s + r.ds.filter((d) => d.status === 'homologado').length, 0);
  const nPend = resumo.reduce((s, r) => s + r.pendentes, 0);
  const nInd = resumo.reduce((s, r) => s + r.ds.filter((d) => d.status === 'indeferido').length, 0);
  const pct = notaMax ? Math.round((obtido / notaMax) * 100) : 0;
  const periodo = fase.data_inicio && fase.data_fase ? `${formatDate(fase.data_inicio)} a ${formatDate(fase.data_fase)}` : fase.data_fase ? `até ${formatDate(fase.data_fase)}` : 'A definir';
  const carater = config?.carater === 'classificatorio' ? 'Classificatório (sem eliminação)' : CARATER_OPCOES.find((o) => o.valor === config?.carater)?.rotulo || 'Não informado';

  async function salvarCategoria(v: Record<string, string>) {
    const dados = { nome: v.nome.trim(), alinea: v.alinea.trim() || null, valor_unitario: parseNum(v.valor) ?? 0, teto_maximo: parseNum(v.teto) ?? 0 };
    if (!dados.nome) return;
    if (catEdit) await updateCategoriaTitulo(catEdit.id, dados);
    else await createCategoriaTitulo({ fase_id: params.faseId, ...dados });
    setModal(null);
    setCatEdit(null);
    await carregar();
  }

  async function excluirCategoria() {
    if (!catEdit || !confirm(`Excluir "${catEdit.nome}" e todos os documentos dela?`)) return;
    await deleteCategoriaTitulo(catEdit.id);
    setModal(null);
    setCatEdit(null);
    await carregar();
  }

  async function salvarDocumento(v: Record<string, string>, arquivos: Record<string, File | null>) {
    if (!v.nome.trim() || !v.categoria) return;
    const url = arquivos.arquivo ? await uploadEstudoArquivo(arquivos.arquivo, 'checklist') : docEdit?.anexo_url || null;
    const dados = { nome: v.nome.trim(), instituicao: v.instituicao.trim() || null, data_conclusao: v.data || null, pontos_atribuidos: parseNum(v.pontos), status: (v.status || 'pendente') as StatusDocumentoTitulo, anexo_url: url };
    if (docEdit) {
      await updateDocumentoTitulo(docEdit.id, dados);
      if (v.categoria !== docEdit.categoria_id) {
        // Mudou de alínea: recria na categoria nova (categoria_id não é editável).
        await createDocumentoTitulo({ categoria_id: v.categoria, ...dados });
        await deleteDocumentoTitulo(docEdit.id);
      }
    } else {
      await createDocumentoTitulo({ categoria_id: v.categoria, ...dados });
    }
    setModal(null);
    setDocEdit(null);
    await carregar();
  }

  async function excluirDocumento() {
    if (!docEdit || !confirm(`Excluir "${docEdit.nome}"?`)) return;
    await deleteDocumentoTitulo(docEdit.id);
    setModal(null);
    setDocEdit(null);
    await carregar();
  }

  async function salvarRegras(v: Record<string, string>) {
    if (v.inicio && v.fim && v.inicio > v.fim) { alert('O início do envio não pode ser depois do fim.'); return; }
    await updateFase(fase!.id, { data_inicio: v.inicio || null, data_fase: v.fim || null });
    setConfig(await salvarEtapaConfig(params.faseId, {
      carater: (v.carater || null) as EtapaConfig['carater'],
      textos: { ...(config?.textos || {}), nota_max: v.nota_max.trim() || null, edital_ref: v.edital_ref.trim() || null },
    }));
    await recarregarFase();
    setModal(null);
  }

  function abrirDoc(catId: string, d?: DocumentoTitulo) {
    setDocEdit(d || null);
    setCatDoc(catId);
    setModal('documento');
  }

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-8">
      {/* Trilha + título */}
      <div className="space-y-4">
        <nav aria-label="Trilha" className="flex items-center gap-2 text-on-surface-variant text-label-sm font-label-sm flex-wrap">
          <Link href="/estudo" className="hover:text-primary">Concursos</Link>
          <span className="material-symbols-outlined text-xs text-outline">chevron_right</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary">{concurso?.nome || 'Concurso'}</Link>
          <span className="material-symbols-outlined text-xs text-outline">chevron_right</span>
          <Link href={base} className="hover:text-primary">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="material-symbols-outlined text-xs text-outline">chevron_right</span>
          <span className="text-primary font-bold">{posicao ? `Fase ${posicao}: ` : ''}{nomeFase}</span>
        </nav>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              {posicao && <span className="px-3 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container text-label-sm font-label-sm font-bold">FASE {posicao}</span>}
              <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface tracking-tight">{/t[ií]tulo/i.test(nomeFase) ? nomeFase : 'Prova de Títulos & Análise Curricular'}</h1>
            </div>
            <p className="text-body-md text-on-surface-variant mt-1">Gerencie os comprovantes e acompanhe a pontuação com o teto individual de cada alínea.</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <Link href={base} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-on-surface text-sm hover:bg-surface-container-low active:scale-95">
              <span className="material-symbols-outlined text-sm">arrow_back</span> Voltar ao Cargo
            </Link>
            <button type="button" onClick={() => setModal('regras')} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 text-on-surface text-sm hover:bg-surface-container-low active:scale-95">
              <span className="material-symbols-outlined text-sm text-secondary">tune</span> Editar Dados da Fase
            </button>
            <button type="button" onClick={() => { setCatEdit(null); setModal('categoria'); }} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-primary text-on-primary text-sm font-bold hover:bg-on-primary-fixed-variant active:scale-95 shadow-md">
              <span className="material-symbols-outlined text-lg">add</span> Adicionar Categoria / Alínea
            </button>
          </div>
        </div>
      </div>

      {/* Metadados */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { icone: 'corporate_fare', cor: 'bg-secondary-container text-on-secondary-container', rot: 'Banca Examinadora', val: concurso?.banca || 'Não informada' },
          { icone: 'calendar_month', cor: 'bg-tertiary-container text-on-tertiary-container', rot: 'Período de Envio', val: periodo },
          { icone: 'verified', cor: 'bg-primary-container text-primary', rot: 'Caráter da Fase', val: carater },
          { icone: 'folder_managed', cor: 'bg-surface-container text-on-surface', rot: 'Status Geral', val: `${categorias.length} ${categorias.length === 1 ? 'categoria' : 'categorias'} • ${totalDocs} ${totalDocs === 1 ? 'doc' : 'docs'}` },
        ].map((m) => (
          <div key={m.rot} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/40 flex items-center gap-3.5 shadow-[0_8px_24px_-4px_rgba(122,83,101,0.05)]">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${m.cor}`}><span className="material-symbols-outlined text-lg">{m.icone}</span></div>
            <div className="min-w-0">
              <span className="text-label-sm font-label-sm text-outline uppercase block">{m.rot}</span>
              <span className="text-base font-bold text-on-surface">{m.val}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Resumo */}
      <div className={`${CARD_ETAPA} p-6 lg:p-8 space-y-6`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-surface-container-high">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary-container/60 text-secondary text-label-sm font-label-sm font-bold">
              <span className="material-symbols-outlined text-sm">insights</span> Pontuação Homologada
            </div>
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-headline-lg font-headline-lg font-extrabold text-primary">{fmt(obtido)}</span>
              <span className="text-headline-md font-headline-md text-outline">/ {fmt(notaMax || null)} pts</span>
              {notaMax > 0 && <span className="ml-2 px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-label-sm font-label-sm font-bold">{pct}% da nota máxima</span>}
            </div>
            <p className="text-body-md text-on-surface-variant">Cálculo com o teto individual de cada alínea{config?.textos?.edital_ref ? ` do ${config.textos.edital_ref}` : ''}.</p>
          </div>
          <div className="bg-primary-container/30 rounded-2xl p-4 border border-primary-container/60 flex items-start gap-3.5 max-w-md">
            <div className="w-9 h-9 rounded-full bg-primary-container flex items-center justify-center text-primary shrink-0"><span className="material-symbols-outlined text-lg">tips_and_updates</span></div>
            <div>
              <h4 className="text-sm text-primary font-bold">Dica</h4>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {potencial > obtido ? `Você tem ${fmt(potencial - obtido)} pts ainda em análise. ` : ''}Confira autenticação digital e códigos de verificação dos certificados — documento sem validação costuma ser indeferido.
              </p>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/30">
            <div className="flex items-center justify-between text-outline"><span className="text-label-sm font-label-sm">Potencial Máximo</span><span className="material-symbols-outlined text-base">trending_up</span></div>
            <span className="text-headline-md font-headline-md text-secondary block mt-2">{fmt(potencial)} pts</span>
            <span className="text-[11px] text-on-surface-variant block">Se todos os pendentes forem deferidos</span>
          </div>
          <div className="bg-surface-container-low rounded-2xl p-4 border border-secondary-container">
            <div className="flex items-center justify-between text-secondary"><span className="text-label-sm font-label-sm">Homologados</span><span className="material-symbols-outlined text-base">check_circle</span></div>
            <span className="text-headline-md font-headline-md text-on-surface block mt-2">{nHom} {nHom === 1 ? 'aprovado' : 'aprovados'}</span>
            <span className="text-[11px] text-secondary font-bold block">Pontos integralizados</span>
          </div>
          <div className="bg-surface-container-low rounded-2xl p-4 border border-tertiary-container">
            <div className="flex items-center justify-between text-tertiary"><span className="text-label-sm font-label-sm">Pendentes</span><span className="material-symbols-outlined text-base">schedule</span></div>
            <span className="text-headline-md font-headline-md text-on-surface block mt-2">{nPend} em análise</span>
            <span className="text-[11px] text-tertiary block">Aguardando parecer da banca</span>
          </div>
          <div className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant/30">
            <div className="flex items-center justify-between text-outline"><span className="text-label-sm font-label-sm">Indeferidos</span><span className="material-symbols-outlined text-base">cancel</span></div>
            <span className="text-headline-md font-headline-md text-on-surface block mt-2">{nInd} {nInd === 1 ? 'rejeitado' : 'rejeitados'}</span>
            <span className="text-[11px] text-outline block">{nInd ? 'Avalie recurso no prazo' : 'Nenhum indeferimento'}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-on-surface-variant text-label-sm font-label-sm bg-surface-container/60 px-4 py-2.5 rounded-2xl">
          <span className="material-symbols-outlined text-secondary text-sm">info</span>
          <span><strong>Regra de cálculo:</strong> a pontuação de cada alínea é limitada ao seu teto máximo; documentos excedentes não somam além do limite.</span>
        </div>
      </div>

      {/* Categorias */}
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-headline-md font-headline-md text-on-surface flex items-center gap-2">
            <span>Categorias e Títulos Cadastrados</span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-label-sm font-label-sm">{categorias.length} {categorias.length === 1 ? 'alínea' : 'alíneas'}</span>
          </h2>
          {config?.textos?.edital_ref && <span className="text-on-surface-variant text-sm hidden sm:inline">{String(config.textos.edital_ref)}</span>}
        </div>

        {categorias.length === 0 && (
          <div className={`${CARD_ETAPA} p-8 text-center space-y-3`}>
            <span className="material-symbols-outlined text-4xl text-outline-variant">workspace_premium</span>
            <p className="text-sm text-on-surface-variant">Nenhuma alínea cadastrada. Copie do edital cada categoria de título com o valor unitário e o teto máximo.</p>
            <button type="button" onClick={() => { setCatEdit(null); setModal('categoria'); }} className="px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">Adicionar primeira alínea</button>
          </div>
        )}

        {resumo.map(({ c, ds, obtido: ob, potencial: pot, pendentes }) => {
          const cheio = ob >= c.teto_maximo && c.teto_maximo > 0;
          const vazio = ds.length === 0;
          const pctCat = c.teto_maximo ? Math.min(100, (Math.max(ob, pot) / c.teto_maximo) * 100) : 0;
          return (
            <div key={c.id} className={`bg-surface-container-lowest rounded-[2rem] border overflow-hidden shadow-[0_8px_24px_-4px_rgba(122,83,101,0.05)] ${vazio ? 'border-dashed border-outline-variant/60' : 'border-outline-variant/40'}`}>
              <div className="p-6 bg-surface-container-low/40 border-b border-outline-variant/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <button type="button" onClick={() => { setCatEdit(c); setModal('categoria'); }} className="space-y-2 text-left" title="Editar alínea">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.alinea && <span className={`px-3 py-0.5 rounded-full text-label-sm font-label-sm font-bold ${vazio ? 'bg-surface-container-highest text-on-surface' : 'bg-primary-container text-primary'}`}>{c.alinea}</span>}
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-label-sm font-label-sm">Valor unitário: {fmt(c.valor_unitario)} pts</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-label-sm font-label-sm font-bold">Teto máximo: {fmt(c.teto_maximo)} pts</span>
                  </div>
                  <h3 className="text-lg text-on-surface font-bold">{c.alinea ? `${c.alinea} — ` : ''}{c.nome}</h3>
                </button>
                <div className="flex items-center gap-4 flex-wrap">
                  <div className="text-right">
                    <div className={`flex items-center justify-end gap-1.5 text-label-sm font-label-sm font-bold ${cheio ? 'text-secondary' : pendentes ? 'text-tertiary' : 'text-outline'}`}>
                      <span className="material-symbols-outlined text-sm">{cheio ? 'task_alt' : pendentes ? 'hourglass_top' : 'radio_button_unchecked'}</span>
                      {fmt(ob)} de {fmt(c.teto_maximo)} pts{cheio ? ' (Teto alcançado)' : pendentes ? ` (${pendentes} em análise)` : ''}
                    </div>
                    <div className="w-48 h-2 bg-surface-container-highest rounded-full mt-1.5 overflow-hidden ml-auto">
                      <div className={`h-full rounded-full transition-all duration-500 ${cheio ? 'bg-secondary' : pendentes ? 'bg-tertiary-container' : 'bg-outline'}`} style={{ width: `${pctCat}%` }} />
                    </div>
                  </div>
                  <button type="button" onClick={() => abrirDoc(c.id)} className="px-3.5 py-2 rounded-2xl bg-surface-container-lowest border border-outline-variant/60 hover:bg-surface-container text-on-surface text-label-sm font-label-sm font-bold inline-flex items-center gap-1.5 active:scale-95">
                    <span className="material-symbols-outlined text-base text-primary">add_circle</span> Adicionar Documento
                  </button>
                </div>
              </div>
              {vazio ? (
                <div className="p-10 text-center flex flex-col items-center justify-center space-y-3">
                  <div className="w-14 h-14 rounded-full bg-primary-container/40 flex items-center justify-center text-primary"><span className="material-symbols-outlined text-2xl">upload_file</span></div>
                  <p className="text-body-md text-on-surface-variant max-w-md">Nenhum comprovante nesta alínea ainda.</p>
                  <button type="button" onClick={() => abrirDoc(c.id)} className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-primary-container text-on-primary-container text-label-sm font-label-sm font-bold active:scale-95">
                    <span className="material-symbols-outlined text-sm">upload_file</span> Anexar comprovante
                  </button>
                </div>
              ) : (
                <div className="p-6 divide-y divide-surface-container">
                  {ds.map((d) => {
                    const st = STATUS_DOC[d.status];
                    return (
                      <div key={d.id} className="py-4 first:pt-0 last:pb-0 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${st.caixa}`}><span className="material-symbols-outlined text-xl">{d.status === 'homologado' ? 'description' : d.status === 'pendente' ? 'pending_actions' : 'block'}</span></div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <h4 className="text-base font-bold text-on-surface">{d.nome}</h4>
                              <span className={`px-2.5 py-0.5 rounded-full text-label-sm font-label-sm font-bold flex items-center gap-1 ${st.cls}`}><span className="material-symbols-outlined text-xs">{st.icone}</span> {st.rot}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-y-1 gap-x-3 text-outline text-label-sm font-label-sm mt-1">
                              {d.instituicao && <span><strong>Instituição:</strong> {d.instituicao}</span>}
                              {d.data_conclusao && <span><strong>Conclusão:</strong> {formatDate(d.data_conclusao)}</span>}
                              <span className={d.status === 'homologado' ? 'text-primary font-bold' : d.status === 'pendente' ? 'text-tertiary font-bold' : 'text-error'}>
                                <strong>Pontos:</strong> {d.status === 'indeferido' ? '0 (indeferido)' : `${fmt(pontosDoc(d, c))} pts${d.status === 'pendente' ? ' (aguardando homologação)' : ''}`}
                              </span>
                            </div>
                            {d.anexo_url && (
                              <div className="flex items-center gap-2 mt-2">
                                <span className="material-symbols-outlined text-sm text-outline">attach_file</span>
                                <a href={d.anexo_url} target="_blank" rel="noreferrer" className="text-xs text-primary font-bold hover:underline truncate">{nomeArquivo(d.anexo_url)}</a>
                                <span className="text-outline text-xs">• Enviado em {formatDate(d.created_at.slice(0, 10))}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                          {d.anexo_url && (
                            <>
                              <a href={d.anexo_url} target="_blank" rel="noreferrer" className="p-2 rounded-full hover:bg-surface-container text-on-surface-variant" title="Visualizar documento"><span className="material-symbols-outlined text-lg">visibility</span></a>
                              <a href={d.anexo_url} download className="p-2 rounded-full hover:bg-surface-container text-on-surface-variant" title="Baixar anexo"><span className="material-symbols-outlined text-lg">download</span></a>
                            </>
                          )}
                          <button type="button" onClick={() => abrirDoc(c.id, d)} className="p-2 rounded-full hover:bg-surface-container text-on-surface-variant" title="Editar informações"><span className="material-symbols-outlined text-lg">edit</span></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {modal === 'categoria' && (
        <ModalCampos titulo={catEdit ? 'Editar categoria / alínea' : 'Adicionar categoria / alínea'} onFechar={() => { setModal(null); setCatEdit(null); }} onSalvar={salvarCategoria} onExcluir={catEdit ? excluirCategoria : undefined}
          inicial={{ nome: catEdit?.nome || '', alinea: catEdit?.alinea || `Alínea ${String.fromCharCode(65 + categorias.length)}`, valor: catEdit ? String(catEdit.valor_unitario).replace('.', ',') : '', teto: catEdit ? String(catEdit.teto_maximo).replace('.', ',') : '' }}
          campos={[
            { chave: 'nome', rotulo: 'Nome da categoria / descrição do título', placeholder: 'Ex: Especialização lato sensu (mínimo 360h)' },
            { chave: 'alinea', rotulo: 'Alínea', metade: true },
            { chave: 'valor', rotulo: 'Valor unitário (pts)', tipo: 'number', metade: true, placeholder: '0,5' },
            { chave: 'teto', rotulo: 'Teto máximo (pts)', tipo: 'number', metade: true, placeholder: '1,5' },
          ]} />
      )}
      {modal === 'documento' && (
        <ModalCampos titulo={docEdit ? 'Editar documento comprobatório' : 'Adicionar documento comprobatório'} onFechar={() => { setModal(null); setDocEdit(null); }} onSalvar={salvarDocumento} onExcluir={docEdit ? excluirDocumento : undefined}
          inicial={{ categoria: docEdit?.categoria_id || catDoc, status: docEdit?.status || 'pendente', nome: docEdit?.nome || '', instituicao: docEdit?.instituicao || '', data: docEdit?.data_conclusao || '', pontos: docEdit?.pontos_atribuidos != null ? String(docEdit.pontos_atribuidos).replace('.', ',') : '' }}
          campos={[
            { chave: 'categoria', rotulo: 'Categoria', tipo: 'select', metade: true, opcoes: categorias.map((c) => ({ valor: c.id, rotulo: `${c.alinea ? `${c.alinea} — ` : ''}${c.nome}` })) },
            { chave: 'status', rotulo: 'Status', tipo: 'select', metade: true, opcoes: [{ valor: 'pendente', rotulo: 'Pendente (em análise)' }, { valor: 'homologado', rotulo: 'Homologado (aprovado)' }, { valor: 'indeferido', rotulo: 'Indeferido (rejeitado)' }] },
            { chave: 'nome', rotulo: 'Nome do documento / curso' },
            { chave: 'instituicao', rotulo: 'Instituição emissora', metade: true },
            { chave: 'data', rotulo: 'Data de conclusão', tipo: 'date', metade: true },
            { chave: 'pontos', rotulo: 'Pontos atribuídos (vazio = valor unitário)', tipo: 'number' },
            { chave: 'arquivo', rotulo: 'Arquivo (PDF assinado)', tipo: 'file' },
          ]} />
      )}
      {modal === 'regras' && (
        <ModalCampos titulo={`Dados da fase — ${nomeFase}`} onFechar={() => setModal(null)} onSalvar={salvarRegras}
          inicial={{ carater: config?.carater || '', inicio: fase.data_inicio || '', fim: fase.data_fase || '', nota_max: config?.textos?.nota_max != null ? String(config.textos.nota_max) : '', edital_ref: config?.textos?.edital_ref != null ? String(config.textos.edital_ref) : '' }}
          campos={[
            { chave: 'carater', rotulo: 'Caráter da fase', tipo: 'select', opcoes: CARATER_OPCOES },
            { chave: 'inicio', rotulo: 'Envio a partir de', tipo: 'date', metade: true },
            { chave: 'fim', rotulo: 'Envio até', tipo: 'date', metade: true },
            { chave: 'nota_max', rotulo: 'Nota máxima da prova de títulos', tipo: 'number', metade: true, placeholder: 'Vazio = soma dos tetos' },
            { chave: 'edital_ref', rotulo: 'Referência do edital', metade: true, placeholder: 'Ex: Edital nº 01/2025' },
          ]} />
      )}
    </div>
  );
}
