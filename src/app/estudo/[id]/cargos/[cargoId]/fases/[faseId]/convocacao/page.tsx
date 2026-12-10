'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, updateFase, getFaseAnexos,
  getComprovantesFase, criarComprovanteFase, excluirComprovanteFase,
  getComunicadoFase, salvarComunicadoFase, getRecursosFase, salvarRecursoFase, excluirRecursoFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { LinhaTempoPrazos, carregarVizinhasAdm } from '@/components/estudo/LinhaTempoPrazos';
import { formatDate, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';
import type { Fase, Cargo, Concurso, FaseAnexo, ComprovanteFase, ComunicadoFase, RecursoFase, TipoComunicado } from '@/types/estudo';

/** Convocação / Resultado — página padrão dos comunicados oficiais
 *  (convocação, gabarito, resultado preliminar/definitivo, resultado de
 *  recurso), redesenhada a partir do Stitch em 28/set/2026.
 *  Acessada pelo Fluxo do Concurso e pelo cargo. Mantém o que já
 *  existia (lido e conferido = situacao_usuario, anotações em
 *  resultado_status, nota e classificação da fase, anexos) e acrescenta:
 *  tipo do comunicado, notas máximas, discursiva, vagas, situação, nota
 *  de corte informada, prazo de recurso e dados da convocação
 *  (estudo_fase_comunicado), recursos registrados (estudo_fase_recurso),
 *  arquivos com nome e tamanho (estudo_fase_comprovante), próxima etapa
 *  e linha do tempo. */

const CARD = 'rounded-[2rem] bg-surface-container-lowest border border-outline-variant/40 shadow-[0_12px_36px_-8px_rgba(74,53,64,0.06),0_2px_8px_-2px_rgba(74,53,64,0.03)]';
const CAMPO = 'w-full bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm text-on-surface focus:ring-2 focus:ring-primary/30';

const TIPOS: Record<TipoComunicado, { rotulo: string; cor: string; ponto: string }> = {
  convocacao: { rotulo: 'Convocação', cor: 'bg-secondary-container text-secondary', ponto: 'bg-secondary' },
  gabarito: { rotulo: 'Gabarito', cor: 'bg-tertiary-container text-tertiary', ponto: 'bg-tertiary' },
  resultado_preliminar: { rotulo: 'Resultado Preliminar', cor: 'bg-primary-container text-primary', ponto: 'bg-primary' },
  resultado_definitivo: { rotulo: 'Resultado Definitivo', cor: 'bg-primary-fixed text-primary', ponto: 'bg-primary' },
  resultado_recurso: { rotulo: 'Resultado de Recurso', cor: 'bg-surface-container text-on-surface-variant', ponto: 'bg-outline' },
};

const RECURSO_SITUACAO: Record<RecursoFase['situacao'], { rotulo: string; cor: string }> = {
  rascunho: { rotulo: 'Rascunho', cor: 'bg-surface-container-high text-outline' },
  protocolado: { rotulo: 'Protocolado', cor: 'bg-surface-container text-on-surface-variant' },
  deferido: { rotulo: 'Deferido ✓', cor: 'bg-secondary-container text-secondary' },
  indeferido: { rotulo: 'Indeferido ✕', cor: 'bg-error-container text-error' },
};

const ITENS_COMUNS = [
  'Documento original oficial com foto',
  'Caneta esferográfica de tinta preta em tubo transparente',
  'Cartão de Confirmação de Inscrição impresso',
  'Garrafa de água transparente e sem rótulo',
];

function tipoPeloNome(nome: string): TipoComunicado {
  const n = nome.toLowerCase();
  if (n.includes('convoca') || n.includes('local')) return 'convocacao';
  if (n.includes('gabarito')) return 'gabarito';
  if (n.includes('recurso')) return 'resultado_recurso';
  if (n.includes('definitiv') || n.includes('final') || n.includes('homolog')) return 'resultado_definitivo';
  return 'resultado_preliminar';
}

function linkDaFase(concursoId: string, cargoId: string, f: Fase): string {
  const base = `/estudo/${concursoId}/cargos/${cargoId}/fases/${f.id}`;
  const mapa: Partial<Record<Fase['modelo_pagina'], string>> = {
    questoes: 'prova', discursiva_temas: 'temas-cotados', taf: 'taf', psicologica: 'psicologica', exames_medicos: 'exames-medicos',
    investigacao_social: 'investigacao-social', titulos: 'titulos', curso_formacao: 'curso-formacao', heteroidentificacao: 'heteroidentificacao',
    nomeacao_posse: 'nomeacao-posse', prova_pratica: 'prova-pratica', prazo_administrativo: 'prazo', convocacao_resultado: 'convocacao',
  };
  const suf = mapa[f.modelo_pagina];
  return suf ? `${base}/${suf}` : base;
}

const num = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));
const fmt = (v: number | null | undefined, casas = 1) => (v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: 2 }));
const parseNum = (t: string) => { const v = parseFloat(t.replace(',', '.')); return Number.isFinite(v) ? v : null; };

function tamanhoLegivel(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export default function ConvocacaoResultadoPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [com, setCom] = useState<ComunicadoFase | null>(null);
  const [recursos, setRecursos] = useState<RecursoFase[]>([]);
  const [arquivos, setArquivos] = useState<ComprovanteFase[]>([]);
  const [anexos, setAnexos] = useState<FaseAnexo[]>([]);
  const [vizinhas, setVizinhas] = useState<{ anterior: Fase | null; proxima: Fase | null }>({ anterior: null, proxima: null });
  const [proximaEtapa, setProximaEtapa] = useState<{ fase: Fase; numero: number | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [processando, setProcessando] = useState(false);

  const [anotacoes, setAnotacoes] = useState('');
  const [anotacoesSalvas, setAnotacoesSalvas] = useState('');
  const [enviando, setEnviando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  // Modal "Editar valores"
  const [modal, setModal] = useState<'resultado' | 'convocacao' | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  // Recurso
  const [novoRecurso, setNovoRecurso] = useState<{ item: string; argumento: string; data: string; situacao: RecursoFase['situacao'] } | null>(null);
  const [novoItemLevar, setNovoItemLevar] = useState('');

  const carregarFase = useCallback(async () => {
    const fs = await getFaseById(params.faseId);
    setFase(fs);
    setAnotacoes(fs?.resultado_status || '');
    setAnotacoesSalvas(fs?.resultado_status || '');
    return fs;
  }, [params.faseId]);
  const carregarRecursos = useCallback(async () => setRecursos(await getRecursosFase(params.faseId)), [params.faseId]);
  const carregarArquivos = useCallback(async () => {
    const [c, a] = await Promise.all([getComprovantesFase(params.faseId), getFaseAnexos(params.faseId)]);
    setArquivos(c);
    setAnexos(a);
  }, [params.faseId]);

  useEffect(() => {
    async function carregar() {
      const [fs, cg, c] = await Promise.all([carregarFase(), getCargoById(params.cargoId), getComunicadoFase(params.faseId)]);
      setCargo(cg);
      setCom(c);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (fs) {
        const v = await carregarVizinhasAdm(params.cargoId, fs.id);
        setVizinhas({ anterior: v.anterior, proxima: v.proxima });
        // Próxima etapa: a próxima fase de PROVA depois desta data; sem ela, a próxima etapa qualquer.
        const ref = fs.data_fase || hojeISOLocal();
        const depois = v.todas.filter((x) => x.id !== fs.id && x.data_fase && x.data_fase > ref).sort((a, b) => a.data_fase!.localeCompare(b.data_fase!));
        const provas = v.todas.filter((x) => x.categoria === 'prova').sort((a, b) => (a.ordem || 0) - (b.ordem || 0) || (a.data_fase || '').localeCompare(b.data_fase || ''));
        const prox = depois.find((x) => x.categoria === 'prova') || depois[0] || null;
        if (prox) setProximaEtapa({ fase: prox, numero: prox.categoria === 'prova' ? provas.findIndex((x) => x.id === prox.id) + 1 : null });
      }
      await Promise.all([carregarRecursos(), carregarArquivos()]);
      setLoading(false);
    }
    carregar();
  }, [params.faseId, params.cargoId, carregarFase, carregarRecursos, carregarArquivos]);

  if (loading || !fase) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');
  const tipo: TipoComunicado = com?.tipo || tipoPeloNome(fase.tipo_fase);
  const ehConvocacao = tipo === 'convocacao';
  const ehResultado = tipo.startsWith('resultado');
  const conferido = fase.situacao_usuario === 'fez_a_prova';
  const anotacoesAlteradas = anotacoes !== anotacoesSalvas;
  const diasPublicacao = fase.data_fase ? diasEntreHojeE(fase.data_fase) : null;
  const aguardandoPublicacao = diasPublicacao !== null && diasPublicacao > 0;

  // Prazo de recurso: o informado aqui ou, sem ele, a próxima etapa do fluxo que fale em recurso.
  const prazoRecurso = com?.prazo_recurso || (vizinhas.proxima && /recurso/i.test(vizinhas.proxima.tipo_fase) ? vizinhas.proxima.data_fase : null);
  const diasRecurso = prazoRecurso ? diasEntreHojeE(prazoRecurso) : null;

  const temEspelho = [...arquivos.map((a) => a.nome_arquivo), ...anexos.map((a) => a.tipo_anexo)].some((n) => /espelho/i.test(n));

  // ---------- Ações ----------
  async function alternarConferido() {
    if (!fase) return;
    setProcessando(true);
    try {
      await updateFase(fase.id, { situacao_usuario: conferido ? 'aguardando' : 'fez_a_prova' });
      await carregarFase();
    } catch (err) {
      console.error('Erro ao atualizar situação:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function salvarAnotacoes() {
    if (!fase) return;
    setProcessando(true);
    try {
      await updateFase(fase.id, { resultado_status: anotacoes.trim() || null });
      await carregarFase();
    } catch (err) {
      console.error('Erro ao salvar anotações:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function mudarTipo(t: TipoComunicado) {
    try {
      setCom(await salvarComunicadoFase(params.faseId, { tipo: t }));
    } catch (err) {
      console.error('Erro ao mudar tipo:', err);
    }
  }

  function abrirResultado() {
    setF({
      nota: num(fase?.nota), notaMax: num(com?.nota_objetiva_max), disc: num(com?.nota_discursiva), discMax: num(com?.nota_discursiva_max),
      classif: fase?.classificacao != null ? String(fase.classificacao) : '', vagas: com?.vagas != null ? String(com.vagas) : '',
      situacao: com?.situacao_resultado || '', obs: com?.situacao_obs || '', corte: num(com?.nota_corte),
      link: com?.link_publicacao || '', prazoRecurso: com?.prazo_recurso || '',
    });
    setModal('resultado');
  }

  function abrirConvocacao() {
    setF({
      provaData: com?.prova_data || '', abre: com?.portao_abre || '', fecha: com?.portao_fecha || '', inicio: com?.inicio_prova || '',
      localNome: com?.local_nome || '', localSala: com?.local_sala || '', localEnd: com?.local_endereco || '',
      proibicoes: com?.proibicoes || '', link: com?.link_publicacao || '',
    });
    setModal('convocacao');
  }

  async function salvarModal() {
    if (!fase) return;
    setProcessando(true);
    try {
      if (modal === 'resultado') {
        const classif = parseInt(f.classif, 10);
        await updateFase(fase.id, { nota: parseNum(f.nota || ''), classificacao: Number.isFinite(classif) ? classif : null });
        const vagas = parseInt(f.vagas, 10);
        setCom(await salvarComunicadoFase(params.faseId, {
          tipo,
          nota_objetiva_max: parseNum(f.notaMax || ''), nota_discursiva: parseNum(f.disc || ''), nota_discursiva_max: parseNum(f.discMax || ''),
          vagas: Number.isFinite(vagas) ? vagas : null,
          situacao_resultado: (f.situacao || null) as ComunicadoFase['situacao_resultado'], situacao_obs: f.obs?.trim() || null,
          nota_corte: parseNum(f.corte || ''), link_publicacao: f.link?.trim() || null, prazo_recurso: f.prazoRecurso || null,
        }));
        await carregarFase();
      } else if (modal === 'convocacao') {
        setCom(await salvarComunicadoFase(params.faseId, {
          tipo,
          prova_data: f.provaData || null, portao_abre: f.abre || null, portao_fecha: f.fecha || null, inicio_prova: f.inicio || null,
          local_nome: f.localNome?.trim() || null, local_sala: f.localSala?.trim() || null, local_endereco: f.localEnd?.trim() || null,
          proibicoes: f.proibicoes?.trim() || null, link_publicacao: f.link?.trim() || null,
        }));
      }
      setModal(null);
    } catch (err) {
      console.error('Erro ao salvar comunicado:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function salvarItensLevar(itens: { texto: string; ok: boolean }[]) {
    try {
      setCom(await salvarComunicadoFase(params.faseId, { tipo, levar_itens: itens }));
    } catch (err) {
      console.error('Erro ao salvar checklist:', err);
    }
  }

  async function salvarNovoRecurso() {
    if (!novoRecurso || !novoRecurso.item.trim()) return;
    try {
      await salvarRecursoFase({ fase_id: params.faseId, item: novoRecurso.item.trim(), argumento: novoRecurso.argumento.trim() || null, data_protocolo: novoRecurso.data || null, situacao: novoRecurso.situacao });
      setNovoRecurso(null);
      await carregarRecursos();
    } catch (err) {
      console.error('Erro ao registrar recurso:', err);
      alert('Não deu pra registrar agora. Tenta de novo em instantes.');
    }
  }

  async function mudarSituacaoRecurso(r: RecursoFase, situacao: RecursoFase['situacao']) {
    await salvarRecursoFase({ id: r.id, fase_id: r.fase_id, item: r.item, situacao });
    await carregarRecursos();
  }

  async function removerRecurso(r: RecursoFase) {
    if (!confirm(`Excluir o recurso "${r.item}"?`)) return;
    if (await excluirRecursoFase(r.id)) await carregarRecursos();
  }

  async function enviarArquivo(arq: File | null | undefined) {
    if (!arq) return;
    if (arq.size > 15 * 1024 * 1024) {
      alert('O arquivo passa de 15 MB. Reduza e tente de novo.');
      return;
    }
    setEnviando(true);
    try {
      const url = await uploadEstudoArquivo(arq, 'comprovantes');
      await criarComprovanteFase({ fase_id: params.faseId, nome_arquivo: arq.name, tamanho_bytes: arq.size, arquivo_url: url });
      await carregarArquivos();
    } catch (err) {
      console.error('Erro ao enviar anexo:', err);
      alert('Não deu pra enviar agora. Tenta de novo em instantes.');
    } finally {
      setEnviando(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  async function removerArquivo(c: ComprovanteFase) {
    if (!confirm(`Excluir "${c.nome_arquivo}"?`)) return;
    if (await excluirComprovanteFase(c.id)) await carregarArquivos();
  }

  // ---------- Derivados do resultado ----------
  const nota = fase.nota;
  const pctAcerto = nota != null && com?.nota_objetiva_max ? Math.round((nota / com.nota_objetiva_max) * 1000) / 10 : null;
  const diffCorte = nota != null && com?.nota_corte != null ? Math.round((nota - com.nota_corte) * 100) / 100 : null;
  const situacaoInfo = com?.situacao_resultado === 'aprovado'
    ? { txt: 'Aprovado p/ próxima fase', cls: 'bg-secondary-container text-secondary' }
    : com?.situacao_resultado === 'eliminado'
      ? { txt: 'Eliminado', cls: 'bg-error-container text-error' }
      : com?.situacao_resultado === 'aguardando'
        ? { txt: 'Aguardando', cls: 'bg-surface-container-high text-on-surface-variant' }
        : null;
  const temResultado = nota != null || fase.classificacao != null || com?.nota_discursiva != null || !!situacaoInfo;

  const itensLevar = com?.levar_itens || [];

  let dica = 'Confira seu nome, inscrição e notas no PDF oficial antes de o prazo de recurso abrir. Havendo divergência na soma de pontos, protocole o pedido no primeiro dia.';
  if (ehConvocacao) dica = 'Visite o local de prova antes, se puder, e calcule o trajeto para chegar antes da abertura dos portões. Separe documento e caneta na véspera.';
  else if (tipo === 'gabarito') dica = 'Confira o gabarito questão por questão com a sua folha de respostas; anote as questões que merecem recurso já com a fonte que as sustenta.';
  else if (tipo === 'resultado_definitivo') dica = 'Com o resultado definitivo publicado, confira a data da próxima etapa e os documentos que ela exige.';

  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16 space-y-6">
      {/* Trilha + ações */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-outline-variant/30">
        <nav aria-label="Trilha" className="text-xs sm:text-sm text-on-surface-variant flex flex-wrap items-center gap-1.5 font-semibold">
          <Link href="/estudo" className="hover:text-primary transition-colors">Concursos</Link>
          <span className="text-outline-variant">›</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="text-outline-variant">›</span>
          <Link href={base} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="text-outline-variant">›</span>
          <Link href={`${base}/fluxo-concurso`} className="hover:text-primary transition-colors">Fluxo do Concurso</Link>
          <span className="text-outline-variant">›</span>
          <span className="text-primary font-bold">Fase Administrativa: {TIPOS[tipo].rotulo}</span>
        </nav>
        <div className="flex items-center gap-3 self-end md:self-auto shrink-0">
          <Link href={`${base}/fluxo-concurso`} className="px-5 py-2.5 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface-variant font-bold text-xs sm:text-sm shadow-sm border border-outline-variant/40 flex items-center gap-1.5 active:scale-95">
            <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao Fluxo
          </Link>
          <button type="button" onClick={salvarAnotacoes} disabled={processando || !anotacoesAlteradas} className="px-5 py-2.5 rounded-full bg-primary hover:bg-primary/90 text-on-primary font-bold text-xs sm:text-sm shadow-md flex items-center gap-2 active:scale-95 disabled:opacity-50">
            <span className="material-symbols-outlined text-base">bookmark_add</span> Salvar Alterações
          </button>
        </div>
      </header>

      {/* Hero */}
      <section className={`${CARD} p-6 sm:p-8 relative overflow-hidden`}>
        <div className="absolute -top-16 -right-16 w-56 h-56 bg-primary-container/20 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <label className={`relative px-3.5 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 cursor-pointer ${TIPOS[tipo].cor}`} title="Mudar o tipo do comunicado">
                <span className={`w-1.5 h-1.5 rounded-full ${TIPOS[tipo].ponto}`} />
                {TIPOS[tipo].rotulo}
                <span className="material-symbols-outlined text-sm">expand_more</span>
                <select value={tipo} onChange={(e) => mudarTipo(e.target.value as TipoComunicado)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Tipo do comunicado">
                  {(Object.keys(TIPOS) as TipoComunicado[]).map((t) => <option key={t} value={t}>{TIPOS[t].rotulo}</option>)}
                </select>
              </label>
            </div>
            <h1 className="font-headline font-extrabold text-2xl sm:text-3xl lg:text-4xl text-on-surface tracking-tight leading-snug">{nomeFase}</h1>
            <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-on-surface-variant pt-1 font-semibold">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-lg">calendar_today</span>
                <span>{aguardandoPublicacao ? 'Previsto para' : 'Publicado em'}: <strong className="text-on-surface">{fase.data_fase ? formatDate(fase.data_fase) : 'a definir'}</strong></span>
              </div>
              <span className="text-outline-variant">•</span>
              <div className="flex items-center gap-1.5">
                <span className={`material-symbols-outlined text-lg ${conferido ? 'text-secondary' : 'text-outline'}`}>{conferido ? 'verified' : 'mark_email_unread'}</span>
                <span>Status: <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-xs ${conferido ? 'bg-secondary-container/60 text-secondary' : 'bg-surface-container text-on-surface-variant'}`}>{conferido ? 'Lido e conferido ✓' : 'Não lido'}</span></span>
              </div>
              {concurso?.banca && (<><span className="text-outline-variant">•</span><span className="text-outline text-xs">Banca: {concurso.banca}</span></>)}
            </div>
          </div>
          <div className="flex flex-row sm:flex-col lg:flex-row items-center gap-3 shrink-0">
            <button type="button" onClick={alternarConferido} disabled={processando} className={`flex-1 sm:flex-initial px-5 py-3 rounded-full font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 ${conferido ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary'}`}>
              <span className="material-symbols-outlined text-base">task_alt</span> {conferido ? 'Conferido (desmarcar)' : 'Marcar como conferido'}
            </button>
            {(com?.link_publicacao || concurso?.link_oficial) ? (
              <a href={(com?.link_publicacao || concurso?.link_oficial)!} target="_blank" rel="noreferrer" className="flex-1 sm:flex-initial px-5 py-3 rounded-full bg-surface-container-low hover:bg-surface-container text-on-surface font-bold text-xs sm:text-sm border border-outline-variant/40 flex items-center justify-center gap-1.5 active:scale-95">
                Abrir publicação oficial <span className="material-symbols-outlined text-sm">open_in_new</span>
              </a>
            ) : (
              <button type="button" onClick={ehConvocacao ? abrirConvocacao : abrirResultado} className="flex-1 sm:flex-initial px-5 py-3 rounded-full bg-surface-container-low text-on-surface-variant font-bold text-xs sm:text-sm border border-dashed border-outline-variant flex items-center justify-center gap-1.5">
                <span className="material-symbols-outlined text-sm">add_link</span> Informar link da publicação
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <main className="lg:col-span-8 space-y-6">
          {/* Meu resultado */}
          {!ehConvocacao && (
            <section className={`${CARD} p-6 sm:p-7`}>
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-outline-variant/20 gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-primary-container/40 text-primary flex items-center justify-center">
                    <span className="material-symbols-outlined text-xl">social_leaderboard</span>
                  </div>
                  <div>
                    <h2 className="font-headline font-bold text-lg text-on-surface">Meu Resultado</h2>
                    <p className="text-xs text-on-surface-variant font-medium">Suas notas, classificação e situação neste comunicado</p>
                  </div>
                </div>
                <button type="button" onClick={abrirResultado} className="text-xs font-bold text-primary hover:underline flex items-center gap-1 shrink-0">
                  <span className="material-symbols-outlined text-sm">edit</span> {temResultado ? 'Editar valores' : 'Informar resultado'}
                </button>
              </div>

              {!temResultado ? (
                <div className="p-4 rounded-2xl bg-surface border border-outline-variant/30 flex items-center gap-3">
                  <span className="material-symbols-outlined text-primary text-xl">hourglass_empty</span>
                  <div>
                    <p className="font-bold text-on-surface text-sm">{aguardandoPublicacao ? 'Aguardando publicação oficial' : 'Resultado ainda não informado'}</p>
                    <p className="text-xs text-on-surface-variant">
                      {aguardandoPublicacao ? `Previsto para ${formatDate(fase.data_fase!)}${concurso?.banca ? ` no site da ${concurso.banca}` : ''}.` : 'Quando sair, informe suas notas e a classificação em "Informar resultado".'}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className={`grid grid-cols-2 ${ehResultado ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-3 sm:gap-4 mb-5`}>
                    <div className="bg-surface-container-low/70 rounded-2xl p-4 border border-outline-variant/30 flex flex-col justify-between">
                      <span className="text-xs text-on-surface-variant font-bold">Nota Objetiva</span>
                      <div className="my-2">
                        <span className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">{fmt(nota)}</span>
                        {com?.nota_objetiva_max != null && <span className="text-xs text-outline font-semibold"> / {fmt(com.nota_objetiva_max)}</span>}
                      </div>
                      {pctAcerto != null ? (
                        <span className="text-[11px] text-secondary font-bold flex items-center gap-0.5"><span className="material-symbols-outlined text-xs">check_circle</span> {fmt(pctAcerto)}% de acerto</span>
                      ) : <span className="text-[11px] text-outline">—</span>}
                    </div>
                    <div className="bg-surface-container-low/70 rounded-2xl p-4 border border-outline-variant/30 flex flex-col justify-between">
                      <span className="text-xs text-on-surface-variant font-bold">Nota Discursiva</span>
                      <div className="my-2">
                        <span className="font-headline font-extrabold text-2xl sm:text-3xl text-on-surface">{fmt(com?.nota_discursiva)}</span>
                        {com?.nota_discursiva_max != null && <span className="text-xs text-outline font-semibold"> / {fmt(com.nota_discursiva_max)}</span>}
                      </div>
                      <span className="text-[11px] text-on-surface-variant font-medium">{temEspelho ? 'Espelho anexado' : com?.nota_discursiva != null ? 'Sem espelho anexado' : '—'}</span>
                    </div>
                    {ehResultado && (
                      <>
                        <div className="bg-surface-container-low/70 rounded-2xl p-4 border border-outline-variant/30 flex flex-col justify-between">
                          <span className="text-xs text-on-surface-variant font-bold">Classificação</span>
                          <div className="my-2">
                            <span className="font-headline font-extrabold text-2xl sm:text-3xl text-primary">{fase.classificacao != null ? `${fase.classificacao}º` : '—'}</span>
                            {fase.classificacao != null && <span className="text-xs text-outline font-semibold"> lugar</span>}
                          </div>
                          <span className="text-[11px] text-on-surface-variant font-medium">
                            {fase.classificacao != null && com?.vagas ? (fase.classificacao <= com.vagas ? `Dentro das vagas (${com.vagas})` : `Fora das vagas (${com.vagas})`) : '—'}
                          </span>
                        </div>
                        <div className="bg-surface-container-low/70 rounded-2xl p-4 border border-outline-variant/30 flex flex-col justify-between">
                          <span className="text-xs text-on-surface-variant font-bold">Situação</span>
                          <div className="my-2">
                            {situacaoInfo ? <span className={`inline-flex px-2.5 py-1.5 rounded-full text-xs font-bold leading-tight text-center ${situacaoInfo.cls}`}>{situacaoInfo.txt}</span> : <span className="text-2xl font-bold text-outline">—</span>}
                          </div>
                          <span className="text-[11px] text-outline font-medium">{com?.situacao_obs || ' '}</span>
                        </div>
                      </>
                    )}
                  </div>
                  {diffCorte !== null ? (
                    <div className="bg-surface rounded-2xl p-4 border border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${diffCorte >= 0 ? 'bg-secondary/10 text-secondary' : 'bg-error/10 text-error'}`}>
                          <span className="material-symbols-outlined text-lg">{diffCorte >= 0 ? 'trending_up' : 'trending_down'}</span>
                        </div>
                        <div className="text-xs sm:text-sm">
                          <span className="text-on-surface font-semibold">Comparativo com o corte informado:</span>
                          <span className="text-on-surface-variant block sm:inline sm:ml-1">Sua nota: <strong className="text-on-surface">{fmt(nota)}</strong> · Corte: <strong className="text-on-surface">{fmt(com?.nota_corte)}</strong></span>
                        </div>
                      </div>
                      <div className={`inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1 rounded-full font-bold text-xs ${diffCorte >= 0 ? 'bg-secondary-container/80 text-secondary' : 'bg-error-container text-error'}`}>
                        <span className="material-symbols-outlined text-sm">{diffCorte >= 0 ? 'north_east' : 'south_east'}</span>
                        {diffCorte === 0 ? 'Exatamente no corte' : `${diffCorte > 0 ? '+' : ''}${fmt(diffCorte)} ${diffCorte > 0 ? 'acima' : 'abaixo'} do corte`}
                      </div>
                    </div>
                  ) : nota != null && (
                    <button type="button" onClick={abrirResultado} className="w-full text-left text-xs text-outline p-3 rounded-2xl border border-dashed border-outline-variant hover:text-primary">
                      Informe a nota de corte (oficial ou estimada) para comparar com a sua nota.
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {/* Convocação */}
          {ehConvocacao && (
            <section className={`${CARD} p-6 sm:p-7`}>
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-outline-variant/20 gap-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary">location_on</span>
                  <h2 className="font-headline font-bold text-base sm:text-lg text-on-surface">Convocação para Prova</h2>
                </div>
                <button type="button" onClick={abrirConvocacao} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">edit</span> {com?.local_nome || com?.prova_data ? 'Editar' : 'Informar local e horário'}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-3 bg-surface-container-low/50 rounded-2xl p-4 border border-outline-variant/30">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-full bg-secondary-container text-secondary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-base">schedule</span>
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-on-surface">Data &amp; Horário</h4>
                      <p className="text-xs text-on-surface-variant font-medium mt-0.5">
                        {com?.prova_data ? new Date(`${com.prova_data}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Não informada'}
                      </p>
                      {(com?.portao_abre || com?.portao_fecha || com?.inicio_prova) && (
                        <p className="text-[11px] text-error font-semibold mt-0.5">
                          {[com.portao_abre && `Portões abrem às ${com.portao_abre.replace(':', 'h')}`, com.portao_fecha && `fecham às ${com.portao_fecha.replace(':', 'h')}`].filter(Boolean).join(' e ')}
                          {com.inicio_prova ? ` (Início: ${com.inicio_prova.replace(':', 'h')})` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-3 pt-2 border-t border-outline-variant/20">
                    <div className="w-8 h-8 rounded-full bg-primary-container/40 text-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-base">domain</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-on-surface">Local de Aplicação</h4>
                      <p className="text-xs text-on-surface-variant font-medium mt-0.5">{com?.local_nome || 'Não informado'}</p>
                      {com?.local_sala && <p className="text-[11px] text-outline font-medium">{com.local_sala}</p>}
                      {com?.local_endereco && <p className="text-[11px] text-outline font-medium">{com.local_endereco}</p>}
                      {(com?.local_endereco || com?.local_nome) && (
                        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([com.local_nome, com.local_endereco].filter(Boolean).join(', '))}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline mt-2">
                          <span className="material-symbols-outlined text-xs">map</span> Ver no mapa
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                <div className="bg-surface-container-low/50 rounded-2xl p-4 border border-outline-variant/30 flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-on-surface mb-2.5 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-secondary text-base">checklist</span> Checklist: Levar no dia da prova
                    </h4>
                    {itensLevar.length === 0 ? (
                      <button type="button" onClick={() => salvarItensLevar(ITENS_COMUNS.map((t) => ({ texto: t, ok: false })))} className="text-xs font-bold text-primary hover:underline">+ Usar itens comuns</button>
                    ) : (
                      <ul className="space-y-2 text-xs text-on-surface-variant font-medium">
                        {itensLevar.map((it, i) => (
                          <li key={i} className="flex items-center gap-2 group">
                            <button type="button" onClick={() => salvarItensLevar(itensLevar.map((x, j) => (j === i ? { ...x, ok: !x.ok } : x)))} className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${it.ok ? 'bg-secondary text-on-secondary' : 'border border-outline-variant'}`} aria-label="Marcar item">
                              {it.ok ? '✓' : ''}
                            </button>
                            <span className={`flex-1 ${it.ok ? '' : 'text-outline'}`}>{it.texto}</span>
                            <button type="button" onClick={() => salvarItensLevar(itensLevar.filter((_, j) => j !== i))} className="opacity-0 group-hover:opacity-100 text-outline hover:text-error" aria-label="Remover item">
                              <span className="material-symbols-outlined text-sm">close</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <form className="flex gap-1.5 mt-3" onSubmit={(e) => { e.preventDefault(); if (novoItemLevar.trim()) { salvarItensLevar([...itensLevar, { texto: novoItemLevar.trim(), ok: false }]); setNovoItemLevar(''); } }}>
                      <input value={novoItemLevar} onChange={(e) => setNovoItemLevar(e.target.value)} placeholder="+ Adicionar item" className="flex-1 bg-surface-container-lowest border-0 rounded-full px-3 py-1.5 text-xs" />
                    </form>
                  </div>
                  {com?.proibicoes && <span className="text-[11px] text-outline mt-3 block pt-2 border-t border-outline-variant/20">{com.proibicoes}</span>}
                </div>
              </div>
            </section>
          )}

          {/* Recursos */}
          {!ehConvocacao && (
            <section className={`${CARD} p-6 sm:p-7`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-4 border-b border-outline-variant/20 gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-tertiary-container/50 text-tertiary flex items-center justify-center">
                    <span className="material-symbols-outlined text-xl">gavel</span>
                  </div>
                  <div>
                    <h2 className="font-headline font-bold text-lg text-on-surface">Recursos Administrativos</h2>
                    <p className="text-xs text-on-surface-variant font-medium">Acompanhe contestações de gabarito ou pontuação</p>
                  </div>
                </div>
                {prazoRecurso && (
                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${diasRecurso !== null && diasRecurso < 0 ? 'bg-surface-container text-outline border-outline-variant/40' : 'bg-primary-container/40 text-primary border-primary/20'}`}>
                    <span className="material-symbols-outlined text-sm">schedule</span>
                    Prazo para recurso: {formatDate(prazoRecurso)}
                    {diasRecurso !== null && (diasRecurso > 0 ? ` — faltam ${diasRecurso} ${diasRecurso === 1 ? 'dia' : 'dias'}` : diasRecurso === 0 ? ' — encerra hoje' : ' — encerrado')}
                  </div>
                )}
              </div>
              {recursos.length === 0 && !novoRecurso ? (
                <div className="p-4 rounded-2xl bg-surface border border-outline-variant/30 flex items-center gap-3">
                  <span className="material-symbols-outlined text-outline text-xl">folder_off</span>
                  <div>
                    <p className="font-bold text-on-surface text-sm">Nenhum recurso registrado</p>
                    <p className="text-xs text-on-surface-variant">Você ainda não registrou contestações para este comunicado.</p>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-outline-variant/30 text-outline text-[11px] uppercase tracking-wider font-bold">
                        <th className="py-2.5 px-3">Item / Questão</th>
                        <th className="py-2.5 px-3">Argumento Resumido</th>
                        <th className="py-2.5 px-3">Data Protocolo</th>
                        <th className="py-2.5 px-3 text-right">Situação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/20 font-medium">
                      {recursos.map((r) => (
                        <tr key={r.id} className="hover:bg-surface-container-low/40 transition-colors group">
                          <td className="py-3 px-3 font-bold text-on-surface">{r.item}</td>
                          <td className="py-3 px-3 text-on-surface-variant max-w-[240px] truncate" title={r.argumento || ''}>{r.argumento || '—'}</td>
                          <td className="py-3 px-3 text-outline whitespace-nowrap">{r.data_protocolo ? formatDate(r.data_protocolo) : '—'}</td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <label className={`relative inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold cursor-pointer ${RECURSO_SITUACAO[r.situacao].cor}`} title="Mudar situação">
                              {RECURSO_SITUACAO[r.situacao].rotulo}
                              <select value={r.situacao} onChange={(e) => mudarSituacaoRecurso(r, e.target.value as RecursoFase['situacao'])} className="absolute inset-0 opacity-0 cursor-pointer">
                                {(Object.keys(RECURSO_SITUACAO) as RecursoFase['situacao'][]).map((s) => <option key={s} value={s}>{RECURSO_SITUACAO[s].rotulo}</option>)}
                              </select>
                            </label>
                            <button type="button" onClick={() => removerRecurso(r)} className="ml-1 opacity-0 group-hover:opacity-100 text-outline hover:text-error align-middle" aria-label="Excluir recurso">
                              <span className="material-symbols-outlined text-sm">delete</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {novoRecurso && (
                        <tr>
                          <td className="py-2 px-1"><input autoFocus value={novoRecurso.item} onChange={(e) => setNovoRecurso({ ...novoRecurso, item: e.target.value })} placeholder="Ex: Questão 34" className={CAMPO} /></td>
                          <td className="py-2 px-1"><input value={novoRecurso.argumento} onChange={(e) => setNovoRecurso({ ...novoRecurso, argumento: e.target.value })} placeholder="Argumento resumido" className={CAMPO} /></td>
                          <td className="py-2 px-1"><input type="date" value={novoRecurso.data} onChange={(e) => setNovoRecurso({ ...novoRecurso, data: e.target.value })} className={CAMPO} /></td>
                          <td className="py-2 px-1">
                            <select value={novoRecurso.situacao} onChange={(e) => setNovoRecurso({ ...novoRecurso, situacao: e.target.value as RecursoFase['situacao'] })} className={CAMPO}>
                              {(Object.keys(RECURSO_SITUACAO) as RecursoFase['situacao'][]).map((s) => <option key={s} value={s}>{RECURSO_SITUACAO[s].rotulo}</option>)}
                            </select>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-4 pt-3 border-t border-outline-variant/20 flex justify-end gap-2">
                {novoRecurso ? (
                  <>
                    <button type="button" onClick={() => setNovoRecurso(null)} className="px-4 py-2 rounded-full text-on-surface-variant font-bold text-xs sm:text-sm">Cancelar</button>
                    <button type="button" onClick={salvarNovoRecurso} disabled={!novoRecurso.item.trim()} className="px-4 py-2 rounded-full bg-primary text-on-primary font-bold text-xs sm:text-sm disabled:opacity-50">Salvar recurso</button>
                  </>
                ) : (
                  <button type="button" onClick={() => setNovoRecurso({ item: '', argumento: '', data: hojeISOLocal(), situacao: 'protocolado' })} className="px-4 py-2 rounded-full bg-surface-container-low hover:bg-surface-container text-primary font-bold text-xs sm:text-sm border border-outline-variant/40 flex items-center gap-1.5 active:scale-95">
                    <span className="material-symbols-outlined text-base">add</span> Registrar recurso
                  </button>
                )}
              </div>
            </section>
          )}
        </main>

        {/* Coluna lateral */}
        <aside className="lg:col-span-4 space-y-6">
          <div className={`${CARD} p-6`}>
            <div className="flex items-center gap-2 mb-3">
              <span className="material-symbols-outlined text-secondary text-lg">flag</span>
              <h3 className="font-headline font-bold text-sm text-on-surface uppercase tracking-wider">Próxima Etapa</h3>
            </div>
            {proximaEtapa ? (
              <div className="bg-surface rounded-2xl p-4 border border-outline-variant/30 space-y-2">
                <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary-container text-primary">
                  {proximaEtapa.numero ? `Fase ${proximaEtapa.numero}` : 'Etapa administrativa'}
                </span>
                <h4 className="font-headline font-bold text-base text-on-surface">{proximaEtapa.fase.tipo_fase.replace(/_/g, ' ')}</h4>
                <div className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium">
                  <span className="material-symbols-outlined text-sm text-outline">event</span>
                  <span>Data prevista: <strong>{proximaEtapa.fase.data_fase ? formatDate(proximaEtapa.fase.data_fase) : 'a definir'}</strong></span>
                </div>
                <div className="pt-2">
                  <Link href={linkDaFase(params.id, params.cargoId, proximaEtapa.fase)} className="text-xs font-bold text-primary hover:underline flex items-center gap-1">
                    Abrir etapa <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </Link>
                </div>
              </div>
            ) : (
              <p className="text-xs text-on-surface-variant">Nenhuma etapa com data depois desta.</p>
            )}
          </div>

          <div className={`${CARD} p-6 space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-lg">edit_note</span>
                <h3 className="font-headline font-bold text-sm text-on-surface uppercase tracking-wider">Anotações Livres</h3>
              </div>
              {!anotacoesAlteradas && anotacoesSalvas && (
                <span className="text-[11px] font-bold text-secondary flex items-center gap-0.5"><span className="material-symbols-outlined text-xs">check</span> Salvo</span>
              )}
            </div>
            <textarea value={anotacoes} onChange={(e) => setAnotacoes(e.target.value)} rows={3} placeholder="Anote impressões sobre sua pontuação, detalhes para o recurso ou orientações da banca..." className="w-full bg-surface rounded-2xl p-3.5 text-xs sm:text-sm text-on-surface border border-outline-variant/40 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none" />
            <div className="flex justify-between items-center text-[11px] text-outline pt-1">
              <span>{anotacoesAlteradas ? 'Alterações não salvas' : `${anotacoes.length} caracteres`}</span>
              <button type="button" onClick={salvarAnotacoes} disabled={processando || !anotacoesAlteradas} className="px-3 py-1 rounded-full bg-primary/10 hover:bg-primary/20 text-primary font-bold disabled:opacity-50">Salvar</button>
            </div>
          </div>

          <div className={`${CARD} p-6 space-y-3`}>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-tertiary text-lg">attach_file</span>
              <h3 className="font-headline font-bold text-sm text-on-surface uppercase tracking-wider">Anexos Oficiais</h3>
            </div>
            <div className="space-y-2">
              {arquivos.map((a) => (
                <div key={a.id} className="flex items-center justify-between p-3 rounded-2xl bg-surface border border-outline-variant/30 hover:border-outline-variant transition-colors group">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-primary text-xl shrink-0">{/\.pdf$/i.test(a.nome_arquivo) ? 'picture_as_pdf' : 'description'}</span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-on-surface truncate">{a.nome_arquivo}</p>
                      <p className="text-[10px] text-outline">{[tamanhoLegivel(a.tamanho_bytes), formatDate(a.created_at.slice(0, 10))].filter(Boolean).join(' • ')}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-on-surface-variant shrink-0">
                    <a href={a.arquivo_url} target="_blank" rel="noreferrer" className="p-1.5 hover:bg-surface-container rounded-full" title="Visualizar documento"><span className="material-symbols-outlined text-base">visibility</span></a>
                    <a href={a.arquivo_url} download={a.nome_arquivo} className="p-1.5 hover:bg-surface-container rounded-full" title="Baixar documento"><span className="material-symbols-outlined text-base">download</span></a>
                    <button type="button" onClick={() => removerArquivo(a)} className="p-1.5 hover:bg-surface-container rounded-full hover:text-error" title="Excluir"><span className="material-symbols-outlined text-base">delete</span></button>
                  </div>
                </div>
              ))}
              {anexos.map((a) => (
                <a key={a.id} href={a.arquivo_url} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 p-3 rounded-2xl bg-surface border border-outline-variant/30 hover:border-outline-variant">
                  <span className="material-symbols-outlined text-tertiary text-xl shrink-0">folder_open</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-on-surface truncate">Anexo da fase ({a.tipo_anexo.replace(/_/g, ' ')})</p>
                    <p className="text-[10px] text-outline">{formatDate(a.created_at.slice(0, 10))}</p>
                  </div>
                  <span className="material-symbols-outlined text-base text-on-surface-variant">visibility</span>
                </a>
              ))}
            </div>
            <label className={`block border-2 border-dashed border-outline-variant/60 rounded-2xl p-4 text-center hover:bg-surface-container-low/40 transition-colors cursor-pointer ${enviando ? 'opacity-60 pointer-events-none' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); enviarArquivo(e.dataTransfer.files?.[0]); }}>
              <span className="material-symbols-outlined text-outline text-2xl">cloud_upload</span>
              <p className="text-xs font-bold text-on-surface mt-1">{enviando ? 'Enviando...' : 'Arraste o documento ou clique para enviar'}</p>
              <p className="text-[10px] text-outline mt-0.5">PDF, PNG ou JPG (até 15MB) — ex.: comunicado, espelho, protocolo</p>
              <input ref={arquivoRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => enviarArquivo(e.target.files?.[0])} />
            </label>
          </div>

          <div className={`${CARD} p-6`}>
            <div className="flex items-center gap-2 text-primary mb-2">
              <span className="material-symbols-outlined text-xl">tips_and_updates</span>
              <h3 className="font-headline font-bold text-sm uppercase tracking-wider text-on-surface">Dica</h3>
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed font-medium">{dica}</p>
          </div>
        </aside>
      </div>

      <LinhaTempoPrazos concursoId={params.id} cargoId={params.cargoId} atual={fase} anterior={vizinhas.anterior} proxima={vizinhas.proxima} iconeAtual="newspaper" />

      {/* Modais */}
      {modal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModal(null)}>
          <div className="bg-surface-container-lowest rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {modal === 'resultado' ? (
              <>
                <h3 className="font-bold text-lg">Meu resultado</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-on-surface-variant">Nota objetiva<input inputMode="decimal" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Máxima possível<input inputMode="decimal" value={f.notaMax} onChange={(e) => setF({ ...f, notaMax: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Nota discursiva<input inputMode="decimal" value={f.disc} onChange={(e) => setF({ ...f, disc: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Máxima possível<input inputMode="decimal" value={f.discMax} onChange={(e) => setF({ ...f, discMax: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Classificação<input inputMode="numeric" value={f.classif} onChange={(e) => setF({ ...f, classif: e.target.value.replace(/\D/g, '') })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Vagas<input inputMode="numeric" value={f.vagas} onChange={(e) => setF({ ...f, vagas: e.target.value.replace(/\D/g, '') })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Situação
                    <select value={f.situacao} onChange={(e) => setF({ ...f, situacao: e.target.value })} className={`${CAMPO} mt-1`}>
                      <option value="">Não informada</option>
                      <option value="aprovado">Aprovado p/ próxima fase</option>
                      <option value="eliminado">Eliminado</option>
                      <option value="aguardando">Aguardando</option>
                    </select>
                  </label>
                  <label className="text-xs text-on-surface-variant">Nota de corte (oficial ou estimada)<input inputMode="decimal" value={f.corte} onChange={(e) => setF({ ...f, corte: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant col-span-2">Observação da situação<input value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} placeholder="Ex: Aguardando TAF" className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Prazo para recurso<input type="date" value={f.prazoRecurso} onChange={(e) => setF({ ...f, prazoRecurso: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Link da publicação<input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://..." className={`${CAMPO} mt-1`} /></label>
                </div>
              </>
            ) : (
              <>
                <h3 className="font-bold text-lg">Convocação para prova</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs text-on-surface-variant col-span-2">Data da prova<input type="date" value={f.provaData} onChange={(e) => setF({ ...f, provaData: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Portões abrem<input type="time" value={f.abre} onChange={(e) => setF({ ...f, abre: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Portões fecham<input type="time" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Início da prova<input type="time" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant">Link da publicação<input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://..." className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant col-span-2">Local (escola / prédio)<input value={f.localNome} onChange={(e) => setF({ ...f, localNome: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant col-span-2">Bloco / sala / carteira<input value={f.localSala} onChange={(e) => setF({ ...f, localSala: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant col-span-2">Endereço<input value={f.localEnd} onChange={(e) => setF({ ...f, localEnd: e.target.value })} className={`${CAMPO} mt-1`} /></label>
                  <label className="text-xs text-on-surface-variant col-span-2">Proibições do edital<input value={f.proibicoes} onChange={(e) => setF({ ...f, proibicoes: e.target.value })} placeholder="Ex: proibido eletrônicos, relógios ou material impresso" className={`${CAMPO} mt-1`} /></label>
                </div>
              </>
            )}
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => setModal(null)} className="flex-1 py-2.5 rounded-full bg-surface-container text-on-surface text-sm font-bold">Cancelar</button>
              <button type="button" onClick={salvarModal} disabled={processando} className="flex-1 py-2.5 rounded-full bg-primary text-on-primary text-sm font-bold disabled:opacity-50">{processando ? 'Salvando...' : 'Salvar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
