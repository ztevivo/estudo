'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getComunicadoFase, salvarComunicadoFase, salvarEtapaConfig,
  getPassosFase, criarPassosFase, atualizarPassoFase, excluirPassoFase,
  getRecursosFase, salvarRecursoFase, excluirRecursoFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { useEtapaBase, CARATER_OPCOES, rotuloCarater, texto, CARD_ETAPA } from '@/components/estudo/etapa/useEtapaBase';
import { TrilhaEtapa } from '@/components/estudo/etapa/TrilhaEtapa';
import { ModalCampos } from '@/components/estudo/etapa/ModalCampos';
import { formatDate, formatDateExtenso, hojeISOLocal, diasEntreHojeE } from '@/lib/utils/format';
import type { ComunicadoFase, EtapaConfig, PassoFase, RecursoFase } from '@/types/estudo';

/** Procedimento de Heteroidentificação — redesenho do Stitch em
 *  28/set/2026. Dados informados pelo candidato: convocação,
 *  data/local e parecer (estudo_fase_comunicado), linha do tempo da
 *  etapa (estudo_fase_passo, com passos sugeridos), recursos
 *  (estudo_fase_recurso) e regras do edital — caráter, descrição,
 *  comissão, registro audiovisual, orientações e resolução de cotas
 *  (estudo_fase_etapa_config). */

const STATUS_CONV: Record<string, { txt: string; cor: string }> = {
  aguardando: { txt: 'Aguardando convocação', cor: 'bg-outline' },
  convocado: { txt: 'Convocado para a comissão', cor: 'bg-secondary' },
  compareceu: { txt: 'Compareceu à comissão', cor: 'bg-secondary' },
  nao_convocado: { txt: 'Não convocado', cor: 'bg-error' },
};

const PARECER: Record<string, { txt: string; caixa: string }> = {
  aguardando: { txt: 'Aguardando parecer', caixa: 'bg-surface-container-low border-surface-container' },
  favoravel: { txt: 'Parecer favorável', caixa: 'bg-primary-fixed/25 border-primary-fixed' },
  desfavoravel: { txt: 'Parecer desfavorável', caixa: 'bg-error-container/40 border-error-container' },
  recurso_deferido: { txt: 'Recurso deferido', caixa: 'bg-secondary-container/40 border-secondary-container' },
  recurso_indeferido: { txt: 'Recurso indeferido', caixa: 'bg-error-container/40 border-error-container' },
};

const PASSOS_SUGERIDOS = [
  { texto: 'Convocação e publicação do horário', descricao: 'Publicação nominal com data, horário e local no diário oficial e na área do candidato.' },
  { texto: 'Apresentação presencial perante a comissão', descricao: 'Comparecimento com documento oficial com foto; o procedimento costuma ser filmado.' },
  { texto: 'Resultado preliminar', descricao: 'Divulgação do parecer da comissão sobre a autodeclaração.' },
  { texto: 'Período recursal', descricao: 'Prazo para recurso contra o parecer, analisado por comissão recursal.' },
  { texto: 'Homologação final', descricao: 'Publicação da lista definitiva e avanço para a próxima fase.' },
];

const ORIENTACOES_SUGERIDAS = [
  'Documento oficial: levar documento original com foto recente e legível.',
  'Aparência: evitar adereços, bonés, lentes coloridas ou maquiagem que alterem as características — confira o que o edital proíbe.',
  'Pontualidade: chegar com antecedência; o portão costuma fechar antes do horário marcado.',
];

function linhas(t: string): string[] {
  return t.split('\n').map((l) => l.trim()).filter(Boolean);
}

function LinhaComTitulo({ l }: { l: string }) {
  const k = l.indexOf(':');
  return k > 0 && k < 40 ? <><strong>{l.slice(0, k + 1)}</strong>{l.slice(k + 1)}</> : <>{l}</>;
}

export default function HeteroidentificacaoPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const { fase, cargo, concurso, posicao, config, setConfig, loading } = useEtapaBase(params);
  const [com, setCom] = useState<ComunicadoFase | null>(null);
  const [passos, setPassos] = useState<PassoFase[]>([]);
  const [recursos, setRecursos] = useState<RecursoFase[]>([]);
  const [modal, setModal] = useState<'dados' | 'regras' | 'passo' | null>(null);
  const [passoEdit, setPassoEdit] = useState<PassoFase | null>(null);
  const [novoRecurso, setNovoRecurso] = useState('');
  const orientRef = useRef<HTMLDivElement>(null);

  const carregar = useCallback(async () => {
    const [c, p, r] = await Promise.all([getComunicadoFase(params.faseId), getPassosFase(params.faseId), getRecursosFase(params.faseId)]);
    setCom(c);
    setPassos(p);
    setRecursos(r);
  }, [params.faseId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading || !fase) return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;

  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');
  const conv = STATUS_CONV[com?.status_convocacao || 'aguardando'];
  const parecer = PARECER[com?.parecer || 'aguardando'];
  const ativo = passos.find((p) => !p.concluido_em) || null;
  const orientacoes = linhas(texto(config, 'orientacoes'));
  const prazoRecurso = com?.prazo_recurso || null;
  const diasRecurso = prazoRecurso ? diasEntreHojeE(prazoRecurso) : null;

  async function salvarDados(v: Record<string, string>) {
    setCom(await salvarComunicadoFase(params.faseId, {
      status_convocacao: (v.status || null) as ComunicadoFase['status_convocacao'],
      prova_data: v.data || null, inicio_prova: v.hora || null,
      local_nome: v.local.trim() || null, local_endereco: v.endereco.trim() || null,
      parecer: (v.parecer || null) as ComunicadoFase['parecer'], parecer_obs: v.parecer_obs.trim() || null,
      prazo_recurso: v.prazo_recurso || null,
    }));
    setModal(null);
  }

  async function salvarRegras(v: Record<string, string>, arquivos: Record<string, File | null>) {
    const url = arquivos.resolucao ? await uploadEstudoArquivo(arquivos.resolucao, 'editais') : config?.modelo_url || null;
    setConfig(await salvarEtapaConfig(params.faseId, {
      carater: (v.carater || null) as EtapaConfig['carater'],
      aviso_edital: v.descricao.trim() || null,
      modelo_url: url,
      textos: { ...(config?.textos || {}), comissao: v.comissao.trim() || null, registro: v.registro.trim() || null, orientacoes: v.orientacoes.trim() || null, recurso: v.recurso.trim() || null },
    }));
    setModal(null);
  }

  async function usarOrientacoesSugeridas() {
    setConfig(await salvarEtapaConfig(params.faseId, { textos: { ...(config?.textos || {}), orientacoes: ORIENTACOES_SUGERIDAS.join('\n') } }));
  }

  async function usarPassosSugeridos() {
    await criarPassosFase(params.faseId, PASSOS_SUGERIDOS);
    await carregar();
  }

  async function alternarPasso(p: PassoFase) {
    await atualizarPassoFase(p.id, { concluido_em: p.concluido_em ? null : hojeISOLocal() });
    await carregar();
  }

  async function salvarPasso(v: Record<string, string>) {
    if (!v.texto.trim()) return;
    if (passoEdit) await atualizarPassoFase(passoEdit.id, { texto: v.texto.trim(), descricao: v.descricao.trim() || null, data_limite: v.data || null });
    else await criarPassosFase(params.faseId, [{ texto: v.texto.trim(), descricao: v.descricao.trim() || null, data_limite: v.data || null }]);
    setModal(null);
    setPassoEdit(null);
    await carregar();
  }

  async function excluirPasso() {
    if (!passoEdit || !confirm(`Excluir "${passoEdit.texto}"?`)) return;
    await excluirPassoFase(passoEdit.id);
    setModal(null);
    setPassoEdit(null);
    await carregar();
  }

  async function adicionarRecurso() {
    if (!novoRecurso.trim()) return;
    await salvarRecursoFase({ fase_id: params.faseId, item: novoRecurso.trim(), data_protocolo: hojeISOLocal(), situacao: 'protocolado' });
    setNovoRecurso('');
    await carregar();
  }

  const RECURSO_ROT: Record<RecursoFase['situacao'], string> = { rascunho: 'Rascunho', protocolado: 'Protocolado', deferido: 'Deferido ✓', indeferido: 'Indeferido ✕' };

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-8">
      <TrilhaEtapa concursoId={params.id} cargoId={params.cargoId} concursoNome={concurso?.nome} cargoNome={cargo?.nome_cargo} rotuloFase={`${posicao ? `Fase ${posicao}: ` : 'Fase: '}${nomeFase}`}>
        {config?.modelo_url ? (
          <a href={config.modelo_url} target="_blank" rel="noreferrer" className="tactile-bounce inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-secondary-fixed/50 hover:bg-secondary-fixed text-on-secondary-container text-label-sm font-label-sm border border-secondary-fixed-dim">
            <span className="material-symbols-outlined text-sm">download</span> Baixar Resolução / Edital de Cotas
          </a>
        ) : (
          <button type="button" onClick={() => setModal('regras')} className="tactile-bounce inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-secondary-fixed/50 text-on-secondary-container text-label-sm font-label-sm border border-secondary-fixed-dim">
            <span className="material-symbols-outlined text-sm">upload</span> Enviar resolução de cotas
          </button>
        )}
        <button type="button" onClick={() => orientRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="tactile-bounce inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary-fixed text-on-primary-fixed text-label-sm font-label-sm">
          <span className="material-symbols-outlined text-sm">info</span> Orientações para o Comparecimento
        </button>
      </TrilhaEtapa>

      {/* Hero */}
      <div className={`${CARD_ETAPA} p-6 md:p-8 relative overflow-hidden`}>
        <div className="absolute -top-16 -right-16 w-64 h-64 bg-primary-fixed/30 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 left-1/3 w-64 h-64 bg-secondary-fixed/30 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 bg-primary-container text-on-primary-container px-3 py-1 rounded-full text-xs font-bold w-fit">
              <span className="material-symbols-outlined text-xs">verified</span> {rotuloCarater(config?.carater, 'reserva de vagas') || 'Caráter não informado'}
            </span>
            <button type="button" onClick={() => setModal('dados')} className="text-xs font-bold text-secondary flex items-center gap-1 bg-secondary-fixed/30 px-3 py-1 rounded-full w-fit hover:bg-secondary-fixed/60">
              <span className="material-symbols-outlined text-sm">edit</span> Informar dados da etapa
            </button>
          </div>
          <div>
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg font-bold text-on-surface tracking-tight">{nomeFase === 'Heteroidentificacao' || nomeFase === 'Heteroidentificação' ? 'Procedimento de Heteroidentificação' : nomeFase}</h1>
            <p className="text-body-md text-on-surface-variant max-w-3xl mt-1 whitespace-pre-line">
              {config?.aviso_edital || 'Verificação complementar da autodeclaração de candidatos negros (pretos e pardos) para confirmação do direito à reserva de vagas. Registre aqui o que o edital descreve sobre esta etapa.'}
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <div className="bg-surface-container-low rounded-2xl p-4 border border-surface-container">
              <div className="flex items-center gap-2 mb-2"><span className="material-symbols-outlined text-primary text-xl">assignment_ind</span><span className="text-label-sm font-label-sm uppercase tracking-wider text-outline">Status da Convocação</span></div>
              <div className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${conv.cor}`} /><span className="text-base font-bold text-on-surface">{conv.txt}</span></div>
            </div>
            <div className="bg-surface-container-low rounded-2xl p-4 border border-surface-container">
              <div className="flex items-center gap-2 mb-2"><span className="material-symbols-outlined text-secondary text-xl">event</span><span className="text-label-sm font-label-sm uppercase tracking-wider text-outline">Data e Horário</span></div>
              <p className="text-base font-bold text-on-surface">{com?.prova_data ? formatDateExtenso(com.prova_data) : fase.data_fase ? formatDateExtenso(fase.data_fase) : 'A definir'}</p>
              {com?.inicio_prova && <p className="text-label-sm font-label-sm text-on-surface-variant">às {com.inicio_prova.replace(':', 'h')}</p>}
            </div>
            <div className="bg-surface-container-low rounded-2xl p-4 border border-surface-container">
              <div className="flex items-center gap-2 mb-2"><span className="material-symbols-outlined text-tertiary text-xl">location_on</span><span className="text-label-sm font-label-sm uppercase tracking-wider text-outline">Local</span></div>
              <p className="text-base font-bold text-on-surface">{com?.local_nome || 'Não informado'}</p>
              {com?.local_endereco && <p className="text-label-sm font-label-sm text-on-surface-variant">{com.local_endereco}</p>}
            </div>
            <div className={`rounded-2xl p-4 border ${parecer.caixa}`}>
              <div className="flex items-center gap-2 mb-2 text-primary"><span className="material-symbols-outlined text-xl">{com?.parecer === 'desfavoravel' || com?.parecer === 'recurso_indeferido' ? 'cancel' : 'check_circle'}</span><span className="text-label-sm font-label-sm uppercase tracking-wider font-bold">Status do Parecer</span></div>
              <span className="text-sm font-bold text-on-surface leading-tight">{parecer.txt}</span>
              {com?.parecer_obs && <p className="text-xs text-on-surface-variant mt-0.5">{com.parecer_obs}</p>}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-8">
          {/* Como funciona */}
          <section className={`${CARD_ETAPA} p-6 md:p-8 space-y-6`}>
            <div className="flex items-center justify-between border-b border-surface-container pb-4 gap-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-secondary-fixed flex items-center justify-center text-secondary"><span className="material-symbols-outlined">gavel</span></div>
                <div>
                  <h2 className="text-headline-md font-headline-md text-on-surface font-bold">Como Funciona a Avaliação Fenotípica</h2>
                  <p className="text-label-sm font-label-sm text-on-surface-variant">Regra geral — confira sempre o seu edital</p>
                </div>
              </div>
              <button type="button" onClick={() => setModal('regras')} className="text-xs font-bold text-primary hover:underline shrink-0">Editar</button>
            </div>
            <div className="space-y-4">
              <div className="p-5 rounded-2xl bg-surface-bright border border-surface-container-high flex gap-4 items-start">
                <span className="material-symbols-outlined text-primary text-2xl shrink-0 mt-0.5">face</span>
                <div className="space-y-1.5">
                  <h3 className="text-body-lg text-on-surface font-bold">Critério: o fenótipo do candidato</h3>
                  <p className="text-body-md text-on-surface-variant leading-relaxed">A comissão considera as <strong className="text-on-surface">características fenotípicas</strong> do candidato no momento do procedimento (cor da pele, textura do cabelo, traços faciais).</p>
                  <div className="mt-2 bg-error-container/40 p-3 rounded-2xl text-xs text-on-surface border border-error-container">
                    <strong className="text-error font-bold block mb-0.5">O que não costuma ser aceito</strong>
                    Documentos de ascendência, fotos antigas ou resultados de outros procedimentos — o critério é o fenótipo atual (Portaria Normativa nº 4/2018, usada como referência por muitos editais; o STF validou a heteroidentificação na ADC 41).
                  </div>
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-surface-bright border border-surface-container-high flex gap-4 items-start">
                <span className="material-symbols-outlined text-tertiary text-2xl shrink-0 mt-0.5">groups</span>
                <div className="space-y-1.5 w-full">
                  <h3 className="text-body-lg text-on-surface font-bold">Composição da Comissão</h3>
                  <p className="text-body-md text-on-surface-variant leading-relaxed whitespace-pre-line">{texto(config, 'comissao') || 'Não informado. Registre em "Editar" como o edital define a comissão (número de membros, suplentes, critérios de diversidade).'}</p>
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-surface-bright border border-surface-container-high flex gap-4 items-start">
                <span className="material-symbols-outlined text-secondary text-2xl shrink-0 mt-0.5">videocam</span>
                <div className="space-y-1.5">
                  <h3 className="text-body-lg text-on-surface font-bold">Registro Audiovisual</h3>
                  <p className="text-body-md text-on-surface-variant leading-relaxed whitespace-pre-line">{texto(config, 'registro') || 'Não informado. Registre se o edital prevê filmagem do procedimento e como ela pode ser usada em recurso.'}</p>
                </div>
              </div>
            </div>
          </section>

          {/* Linha do tempo */}
          <section className={`${CARD_ETAPA} p-6 md:p-8 space-y-6`}>
            <div className="flex items-center justify-between border-b border-surface-container pb-4 gap-2 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary-fixed flex items-center justify-center text-primary"><span className="material-symbols-outlined">timeline</span></div>
                <div>
                  <h2 className="text-headline-md font-headline-md text-on-surface font-bold">Fluxo e Linha do Tempo da Heteroidentificação</h2>
                  <p className="text-label-sm font-label-sm text-on-surface-variant">Marque cada passo quando acontecer</p>
                </div>
              </div>
              {passos.length > 0 && (
                <span className="text-xs font-bold text-primary bg-primary-fixed/40 px-3 py-1 rounded-full">{ativo ? `Fase atual: ${ativo.texto}` : 'Todas as etapas concluídas'}</span>
              )}
            </div>
            {passos.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-outline-variant text-center space-y-3">
                <p className="text-sm text-on-surface-variant">Nenhum passo cadastrado ainda.</p>
                <button type="button" onClick={usarPassosSugeridos} className="px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-bold inline-flex items-center gap-1"><span className="material-symbols-outlined text-sm">auto_awesome</span> Usar o fluxo padrão</button>
              </div>
            ) : (
              <div className="relative pl-8 space-y-6 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface-container-high">
                {passos.map((p, i) => {
                  const feito = !!p.concluido_em;
                  const atual = ativo?.id === p.id;
                  return (
                    <div key={p.id} className={`relative ${!feito && !atual ? 'opacity-75' : ''}`}>
                      <button type="button" onClick={() => alternarPasso(p)} title={feito ? 'Desmarcar' : 'Marcar como concluído'} className={`absolute -left-8 top-1 w-6 h-6 rounded-full flex items-center justify-center ring-4 shadow-sm ${feito ? 'bg-secondary text-white ring-surface-container-lowest' : atual ? 'bg-primary text-white ring-primary-fixed' : 'bg-surface-container-high text-outline ring-surface-container-lowest'}`}>
                        <span className="material-symbols-outlined text-xs">{feito ? 'done' : atual ? 'how_to_reg' : 'pending'}</span>
                      </button>
                      <button type="button" onClick={() => { setPassoEdit(p); setModal('passo'); }} className={`w-full text-left p-4 rounded-2xl border ${atual ? 'bg-primary-fixed/20 border-primary-fixed' : 'bg-surface-bright border-surface-container-high'}`}>
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                          <span className={`text-base font-bold ${atual ? 'text-on-primary-fixed' : 'text-on-surface'}`}>{i + 1}. {p.texto}</span>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full w-fit ${feito ? 'text-secondary bg-secondary-fixed/50' : atual ? 'text-primary bg-primary-fixed' : 'text-outline bg-surface-container'}`}>
                            {feito ? `Concluído em ${formatDate(p.concluido_em!)}` : p.data_limite ? `Previsto para ${formatDate(p.data_limite)}` : atual ? 'Em andamento' : 'Pendente'}
                          </span>
                        </div>
                        {p.descricao && <p className="text-sm text-on-surface-variant">{p.descricao}</p>}
                      </button>
                    </div>
                  );
                })}
                <button type="button" onClick={() => { setPassoEdit(null); setModal('passo'); }} className="text-xs font-bold text-primary hover:underline">+ Adicionar passo</button>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div ref={orientRef} className={`${CARD_ETAPA} p-6 space-y-4 scroll-mt-28`}>
            <div className="flex items-center gap-2.5 text-secondary">
              <span className="material-symbols-outlined text-2xl">checklist</span>
              <h3 className="text-lg font-bold text-on-surface">Orientações Importantes</h3>
            </div>
            {orientacoes.length === 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-on-surface-variant">Nenhuma orientação cadastrada.</p>
                <button type="button" onClick={usarOrientacoesSugeridas} className="text-xs font-bold text-primary hover:underline">+ Usar orientações comuns (confira no edital)</button>
              </div>
            ) : (
              <ul className="space-y-3 text-sm text-on-surface-variant">
                {orientacoes.map((l, i) => (
                  <li key={i} className="flex items-start gap-2.5"><span className="material-symbols-outlined text-secondary text-base mt-0.5 shrink-0">check_small</span><span><LinhaComTitulo l={l} /></span></li>
                ))}
              </ul>
            )}
            {config?.modelo_url && (
              <a href={config.modelo_url} target="_blank" rel="noreferrer" className="w-full py-2.5 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-high text-xs font-bold flex items-center justify-center gap-1.5">
                <span className="material-symbols-outlined text-sm">assignment</span> Ver resolução / portaria completa
              </a>
            )}
          </div>

          <div className={`${CARD_ETAPA} p-6 space-y-4`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-tertiary">
                <span className="material-symbols-outlined text-2xl">policy</span>
                <h3 className="text-lg font-bold text-on-surface">Recurso</h3>
              </div>
              {prazoRecurso && (
                <span className="text-xs bg-tertiary-fixed text-on-tertiary-fixed px-2 py-0.5 rounded-full font-bold">
                  {diasRecurso !== null && diasRecurso >= 0 ? `até ${formatDate(prazoRecurso)}` : 'encerrado'}
                </span>
              )}
            </div>
            <p className="text-sm text-on-surface-variant whitespace-pre-line">{texto(config, 'recurso') || 'Em caso de parecer desfavorável, o edital costuma prever recurso a uma comissão recursal. Registre o prazo e as regras em "Informar dados" e "Editar".'}</p>
            {recursos.length > 0 && (
              <ul className="space-y-1.5 text-xs">
                {recursos.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface-bright group">
                    <span className="text-on-surface font-semibold">{r.item}{r.data_protocolo ? <span className="text-outline font-normal"> · {formatDate(r.data_protocolo)}</span> : null}</span>
                    <span className="flex items-center gap-1">
                      <select value={r.situacao} onChange={async (e) => { await salvarRecursoFase({ id: r.id, fase_id: r.fase_id, item: r.item, situacao: e.target.value as RecursoFase['situacao'] }); await carregar(); }} className="bg-surface-container border-0 rounded-full text-[11px] py-0.5 pl-2 pr-6 font-bold">
                        {(Object.keys(RECURSO_ROT) as RecursoFase['situacao'][]).map((s) => <option key={s} value={s}>{RECURSO_ROT[s]}</option>)}
                      </select>
                      <button type="button" onClick={async () => { if (confirm('Excluir este recurso?') && await excluirRecursoFase(r.id)) await carregar(); }} className="opacity-0 group-hover:opacity-100 text-outline hover:text-error" aria-label="Excluir"><span className="material-symbols-outlined text-sm">delete</span></button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); adicionarRecurso(); }}>
              <input value={novoRecurso} onChange={(e) => setNovoRecurso(e.target.value)} placeholder="Registrar recurso protocolado..." className="flex-1 bg-surface-container-low border-0 rounded-full px-3 py-2 text-xs" />
              <button type="submit" disabled={!novoRecurso.trim()} className="px-3 py-2 rounded-full bg-secondary-fixed text-on-secondary-fixed text-xs font-bold disabled:opacity-50">Salvar</button>
            </form>
          </div>

          <div className="rounded-[2rem] p-6 border border-primary-fixed bg-gradient-to-br from-primary-fixed/40 via-surface-container-lowest to-secondary-fixed/40">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-full bg-primary-fixed flex items-center justify-center shrink-0 text-primary"><span className="material-symbols-outlined">tips_and_updates</span></div>
              <div className="space-y-1.5">
                <span className="text-sm font-bold text-primary">Dica</span>
                <p className="text-xs text-on-surface-variant leading-relaxed">Confira na convocação o horário exato e o que é proibido usar no dia. Se o parecer for desfavorável, anote o fundamento publicado: ele é a base do recurso.</p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {modal === 'dados' && (
        <ModalCampos titulo="Dados da etapa" onFechar={() => setModal(null)} onSalvar={salvarDados}
          inicial={{ status: com?.status_convocacao || '', data: com?.prova_data || '', hora: com?.inicio_prova || '', local: com?.local_nome || '', endereco: com?.local_endereco || '', parecer: com?.parecer || '', parecer_obs: com?.parecer_obs || '', prazo_recurso: com?.prazo_recurso || '' }}
          campos={[
            { chave: 'status', rotulo: 'Status da convocação', tipo: 'select', opcoes: Object.entries(STATUS_CONV).map(([valor, v]) => ({ valor, rotulo: v.txt })) },
            { chave: 'data', rotulo: 'Data', tipo: 'date', metade: true },
            { chave: 'hora', rotulo: 'Horário', tipo: 'time', metade: true },
            { chave: 'local', rotulo: 'Local' },
            { chave: 'endereco', rotulo: 'Endereço / detalhe do local' },
            { chave: 'parecer', rotulo: 'Parecer', tipo: 'select', opcoes: Object.entries(PARECER).map(([valor, v]) => ({ valor, rotulo: v.txt })) },
            { chave: 'parecer_obs', rotulo: 'Observação do parecer', placeholder: 'Ex: unanimidade da comissão' },
            { chave: 'prazo_recurso', rotulo: 'Prazo final de recurso', tipo: 'date', metade: true },
          ]} />
      )}
      {modal === 'regras' && (
        <ModalCampos titulo={`Regras do edital — ${nomeFase}`} onFechar={() => setModal(null)} onSalvar={salvarRegras}
          inicial={{ carater: config?.carater || '', descricao: config?.aviso_edital || '', comissao: texto(config, 'comissao'), registro: texto(config, 'registro'), orientacoes: texto(config, 'orientacoes'), recurso: texto(config, 'recurso') }}
          campos={[
            { chave: 'carater', rotulo: 'Caráter da fase', tipo: 'select', opcoes: CARATER_OPCOES },
            { chave: 'descricao', rotulo: 'Descrição da etapa no edital', tipo: 'textarea' },
            { chave: 'comissao', rotulo: 'Composição da comissão', tipo: 'textarea' },
            { chave: 'registro', rotulo: 'Registro audiovisual / filmagem', tipo: 'textarea' },
            { chave: 'orientacoes', rotulo: 'Orientações (uma por linha, "Título: texto")', tipo: 'textarea' },
            { chave: 'recurso', rotulo: 'Regras de recurso', tipo: 'textarea' },
            { chave: 'resolucao', rotulo: 'Resolução / edital de cotas (arquivo)', tipo: 'file' },
          ]} />
      )}
      {modal === 'passo' && (
        <ModalCampos titulo={passoEdit ? 'Editar passo' : 'Novo passo'} onFechar={() => { setModal(null); setPassoEdit(null); }} onSalvar={salvarPasso} onExcluir={passoEdit ? excluirPasso : undefined}
          inicial={{ texto: passoEdit?.texto || '', descricao: passoEdit?.descricao || '', data: passoEdit?.data_limite || '' }}
          campos={[
            { chave: 'texto', rotulo: 'Passo' },
            { chave: 'descricao', rotulo: 'Descrição', tipo: 'textarea' },
            { chave: 'data', rotulo: 'Data prevista', tipo: 'date', metade: true },
          ]} />
      )}
    </div>
  );
}
