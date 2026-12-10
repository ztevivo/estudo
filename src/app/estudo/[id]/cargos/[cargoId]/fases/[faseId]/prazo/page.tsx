'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getFaseById, getCargoById, getConcursoById, updateFase, getFaseAnexos,
  getPassosFase, criarPassosFase, atualizarPassoFase, excluirPassoFase,
  getComprovantesFase, criarComprovanteFase, excluirComprovanteFase,
} from '@/lib/supabase/estudo';
import { uploadEstudoArquivo } from '@/lib/supabase/storage';
import { LembretesFase } from '@/components/estudo/LembretesFase';
import { LinhaTempoPrazos, carregarVizinhasAdm } from '@/components/estudo/LinhaTempoPrazos';
import { formatDate, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';
import type { Fase, Cargo, Concurso, FaseAnexo, PassoFase, ComprovanteFase } from '@/types/estudo';

/** Prazo Administrativo — página padrão das etapas administrativas com
 *  data-limite (inscrição, isenção, pagamento, recursos, cartão de
 *  confirmação), redesenhada a partir do Stitch em 28/set/2026
 * . Acessada pelo Fluxo do Concurso e pelo cargo; é aqui que
 *  o candidato informa os dados da etapa. Mantém tudo o que já existia
 *  (situação, anotações em resultado_status, anexos da fase, portal
 *  oficial) e acrescenta: início do prazo e hora limite (estudo_fase),
 *  passo a passo (estudo_fase_passo), comprovantes com nome e tamanho
 *  (estudo_fase_comprovante) e a linha do tempo com a etapa anterior e
 *  a próxima. Lembretes reais (sino + e-mail) em LembretesFase — 28/set/2026. */

const CARD = 'rounded-[2rem] bg-surface-container-lowest border border-outline-variant/30 shadow-[0_14px_34px_-4px_rgba(235,185,206,0.22),0_4px_12px_-2px_rgba(203,232,235,0.18)]';

/** Passos sugeridos pelo nome da etapa — o usuário pode editar tudo. */
function passosSugeridos(nome: string, fim: string | null, banca: string | null): { texto: string; data_limite?: string | null }[] {
  const n = nome.toLowerCase();
  const ate = fim ? ` até ${formatDate(fim)}` : '';
  const site = banca ? `no site da ${banca}` : 'no site da banca';
  if (n.includes('pagamento') || n.includes('boleto') || n.includes('taxa')) {
    return [
      { texto: `Gerar o boleto ${site}` },
      { texto: 'Conferir os dados do candidato e o valor' },
      { texto: `Pagar${ate} no banco ou aplicativo`, data_limite: fim },
      { texto: 'Salvar e anexar o comprovante de pagamento nesta página' },
    ];
  }
  if (n.includes('isen')) {
    return [
      { texto: 'Separar os documentos exigidos no edital (NIS/CadÚnico ou outro critério)' },
      { texto: `Preencher o requerimento de isenção ${site}` },
      { texto: `Enviar o pedido${ate}`, data_limite: fim },
      { texto: 'Anexar o comprovante do pedido nesta página' },
    ];
  }
  if (n.includes('recurso') || n.includes('impugna')) {
    return [
      { texto: 'Ler o resultado ou gabarito e anotar o que será contestado' },
      { texto: 'Redigir a argumentação com base no edital e na bibliografia' },
      { texto: `Protocolar ${site}${ate}`, data_limite: fim },
      { texto: 'Anexar o protocolo do recurso nesta página' },
    ];
  }
  if (n.includes('cartão') || n.includes('cartao') || n.includes('confirma')) {
    return [
      { texto: 'Acessar a área do candidato' },
      { texto: 'Baixar o cartão de confirmação' },
      { texto: 'Conferir local, data e horário da prova' },
      { texto: 'Anexar o cartão nesta página', data_limite: fim },
    ];
  }
  if (n.includes('inscri')) {
    return [
      { texto: `Criar ou acessar o cadastro ${site}` },
      { texto: 'Escolher cargo, cidade de prova e atendimento especial (se houver)' },
      { texto: `Conferir os dados e confirmar a inscrição${ate}`, data_limite: fim },
      { texto: 'Salvar o comprovante de inscrição nesta página' },
    ];
  }
  return [
    { texto: 'Ler o comunicado oficial desta etapa' },
    { texto: `Cumprir o que o edital pede${ate}`, data_limite: fim },
    { texto: 'Anexar o comprovante nesta página' },
  ];
}

function dicaDaEtapa(nome: string, dias: number | null): string {
  const n = nome.toLowerCase();
  if (n.includes('pagamento') || n.includes('boleto') || n.includes('taxa')) return 'Pague com antecedência: a compensação bancária do boleto pode levar até 3 dias úteis para aparecer como confirmada no portal da banca.';
  if (n.includes('recurso')) return 'Fundamente o recurso com o texto do edital e com a bibliografia; recursos genéricos costumam ser indeferidos.';
  if (n.includes('isen')) return 'Confira se os dados do seu cadastro (NIS, nome, CPF) estão iguais aos da base oficial — divergência é o motivo mais comum de indeferimento.';
  if (n.includes('cartão') || n.includes('cartao') || n.includes('confirma')) return 'Confira o endereço do local com antecedência e planeje o trajeto para chegar antes da abertura dos portões.';
  if (dias !== null && dias > 0 && dias <= 3) return 'Faltam poucos dias: resolva hoje para não depender de instabilidade no site da banca na última hora.';
  return 'Guarde protocolos e comprovantes aqui: eles são a sua prova caso algo precise ser contestado depois.';
}

function tamanhoLegivel(bytes: number | null): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export default function PrazoAdministrativoPage({ params }: { params: { id: string; cargoId: string; faseId: string } }) {
  const [fase, setFase] = useState<Fase | null>(null);
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [anexos, setAnexos] = useState<FaseAnexo[]>([]);
  const [passos, setPassos] = useState<PassoFase[]>([]);
  const [comprovantes, setComprovantes] = useState<ComprovanteFase[]>([]);
  const [vizinhas, setVizinhas] = useState<{ anterior: Fase | null; proxima: Fase | null }>({ anterior: null, proxima: null });
  const [loading, setLoading] = useState(true);
  const [processando, setProcessando] = useState(false);

  // Edição
  const [anotacoes, setAnotacoes] = useState('');
  const [anotacoesSalvas, setAnotacoesSalvas] = useState('');
  const [editandoPeriodo, setEditandoPeriodo] = useState(false);
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [hora, setHora] = useState('');
  const [novoPasso, setNovoPasso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const carregarFase = useCallback(async () => {
    const f = await getFaseById(params.faseId);
    setFase(f);
    if (f) {
      setAnotacoes(f.resultado_status || '');
      setAnotacoesSalvas(f.resultado_status || '');
      setInicio(f.data_inicio || '');
      setFim(f.data_fase || '');
      setHora(f.hora_limite || '');
    }
    return f;
  }, [params.faseId]);

  const carregarPassos = useCallback(async () => setPassos(await getPassosFase(params.faseId)), [params.faseId]);
  const carregarArquivos = useCallback(async () => {
    const [c, a] = await Promise.all([getComprovantesFase(params.faseId), getFaseAnexos(params.faseId)]);
    setComprovantes(c);
    setAnexos(a);
  }, [params.faseId]);

  useEffect(() => {
    async function carregar() {
      const [f, cg] = await Promise.all([carregarFase(), getCargoById(params.cargoId)]);
      setCargo(cg);
      if (cg) setConcurso(await getConcursoById(cg.concurso_id));
      if (f) {
        const v = await carregarVizinhasAdm(params.cargoId, f.id);
        setVizinhas({ anterior: v.anterior, proxima: v.proxima });
      }
      await Promise.all([carregarPassos(), carregarArquivos()]);
      setLoading(false);
    }
    carregar();
  }, [params.cargoId, carregarFase, carregarPassos, carregarArquivos]);

  async function mudarSituacao(nova: Fase['situacao_usuario']) {
    if (!fase || fase.situacao_usuario === nova) return;
    setProcessando(true);
    try {
      await updateFase(fase.id, { situacao_usuario: nova });
      await carregarFase();
    } catch (err) {
      console.error('Erro ao atualizar situação do prazo:', err);
      alert('Não deu pra atualizar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  const periodoAlterado = !!fase && (inicio !== (fase.data_inicio || '') || fim !== (fase.data_fase || '') || hora !== (fase.hora_limite || ''));
  const anotacoesAlteradas = anotacoes !== anotacoesSalvas;

  async function salvarTudo() {
    if (!fase) return;
    if (inicio && fim && inicio > fim) {
      alert('O início do prazo não pode ser depois do término.');
      return;
    }
    setProcessando(true);
    try {
      await updateFase(fase.id, {
        resultado_status: anotacoes.trim() || null,
        data_inicio: inicio || null,
        data_fase: fim || null,
        hora_limite: hora || null,
      });
      await carregarFase();
      setEditandoPeriodo(false);
    } catch (err) {
      console.error('Erro ao salvar o prazo:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function adicionarPasso() {
    if (!novoPasso.trim()) return;
    try {
      await criarPassosFase(params.faseId, [{ texto: novoPasso.trim() }]);
      setNovoPasso('');
      await carregarPassos();
    } catch (err) {
      console.error('Erro ao adicionar passo:', err);
      alert('Não deu pra adicionar agora. Tenta de novo em instantes.');
    }
  }

  async function usarSugeridos() {
    if (!fase) return;
    try {
      await criarPassosFase(params.faseId, passosSugeridos(fase.tipo_fase, fase.data_fase, concurso?.banca || null));
      await carregarPassos();
    } catch (err) {
      console.error('Erro ao criar passos sugeridos:', err);
    }
  }

  async function alternarPasso(p: PassoFase) {
    try {
      await atualizarPassoFase(p.id, { concluido_em: p.concluido_em ? null : hojeISOLocal() });
      await carregarPassos();
    } catch (err) {
      console.error('Erro ao marcar passo:', err);
    }
  }

  async function removerPasso(p: PassoFase) {
    if (!confirm(`Excluir o passo "${p.texto}"?`)) return;
    if (await excluirPassoFase(p.id)) await carregarPassos();
  }

  async function enviarComprovante(arquivo: File | null | undefined) {
    if (!arquivo) return;
    if (arquivo.size > 10 * 1024 * 1024) {
      alert('O arquivo passa de 10 MB. Reduza e tente de novo.');
      return;
    }
    setEnviando(true);
    try {
      const url = await uploadEstudoArquivo(arquivo, 'comprovantes');
      await criarComprovanteFase({ fase_id: params.faseId, nome_arquivo: arquivo.name, tamanho_bytes: arquivo.size, arquivo_url: url });
      await carregarArquivos();
    } catch (err) {
      console.error('Erro ao enviar comprovante:', err);
      alert('Não deu pra enviar agora. Tenta de novo em instantes.');
    } finally {
      setEnviando(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  }

  async function removerComprovante(c: ComprovanteFase) {
    if (!confirm(`Excluir "${c.nome_arquivo}"?`)) return;
    if (await excluirComprovanteFase(c.id)) await carregarArquivos();
  }

  if (loading || !fase) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  const base = `/estudo/${params.id}/cargos/${params.cargoId}`;
  const situacao = fase.situacao_usuario;
  const realizado = situacao === 'fez_a_prova';
  const naoSeAplica = situacao === 'nao_fez';
  const dias = fase.data_fase ? diasEntreHojeE(fase.data_fase) : null;
  const total = fase.data_inicio && fase.data_fase ? Math.max(1, diasEntreHojeE(fase.data_fase) - diasEntreHojeE(fase.data_inicio)) : null;
  const decorrido = fase.data_inicio ? -diasEntreHojeE(fase.data_inicio) : null;
  const pctPeriodo = total && decorrido !== null ? Math.min(100, Math.max(0, Math.round((decorrido / total) * 100))) : null;
  const concluidos = passos.filter((p) => p.concluido_em).length;
  const totalArquivos = comprovantes.length + anexos.length;
  const nomeFase = fase.tipo_fase.replace(/_/g, ' ');

  let contagem = 'Sem prazo cadastrado';
  let corContagem = 'text-outline';
  if (dias !== null) {
    if (dias > 0) { contagem = `Faltam ${dias} ${dias === 1 ? 'dia' : 'dias'}`; corContagem = 'text-primary'; }
    else if (dias === 0) { contagem = 'Encerra hoje'; corContagem = 'text-amber-700'; }
    else { contagem = 'Prazo encerrado'; corContagem = 'text-error'; }
  }

  const statusPill = realizado
    ? { txt: 'Realizado ✓', cls: 'bg-secondary-container text-secondary', ponto: 'bg-secondary' }
    : naoSeAplica
      ? { txt: 'Não se aplica', cls: 'bg-surface-container-high text-outline', ponto: 'bg-outline' }
      : { txt: 'Aguardando', cls: 'bg-primary-container text-primary', ponto: 'bg-primary animate-pulse' };

  const dominio = concurso?.link_oficial ? concurso.link_oficial.replace(/^https?:\/\//, '').replace(/\/$/, '') : null;


  return (
    <div className="w-full max-w-7xl mx-auto pt-6 pb-16">
      {/* 1. Trilha + ações */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <nav aria-label="Trilha de navegação" className="flex items-center flex-wrap gap-1.5 text-label-sm font-label-sm text-outline">
          <Link href="/estudo" className="hover:text-primary transition-colors">Concursos</Link>
          <span className="text-outline-variant font-normal">›</span>
          <Link href={`/estudo/${params.id}`} className="hover:text-primary transition-colors">{concurso?.nome || 'Concurso'}</Link>
          <span className="text-outline-variant font-normal">›</span>
          <Link href={base} className="hover:text-primary transition-colors">{cargo?.nome_cargo || 'Cargo'}</Link>
          <span className="text-outline-variant font-normal">›</span>
          <Link href={`${base}/fluxo-concurso`} className="hover:text-primary transition-colors">Fluxo do Concurso</Link>
          <span className="text-outline-variant font-normal">›</span>
          <span className="text-primary font-bold">Fase Administrativa: {nomeFase}</span>
        </nav>
        <div className="flex items-center gap-3 self-end md:self-auto shrink-0">
          <Link href={`${base}/fluxo-concurso`} className="inline-flex items-center gap-1.5 bg-surface-container text-on-surface hover:bg-surface-container-high px-4 py-2 text-label-sm font-label-sm rounded-full transition-all active:scale-95">
            <span className="material-symbols-outlined text-[18px]">arrow_back</span> Voltar ao Fluxo
          </Link>
          <button type="button" onClick={salvarTudo} disabled={processando || (!periodoAlterado && !anotacoesAlteradas)} className="inline-flex items-center gap-1.5 bg-primary text-on-primary px-5 py-2 text-label-sm font-label-sm rounded-full shadow-sm hover:opacity-95 transition-all active:scale-95 disabled:opacity-50">
            <span className="material-symbols-outlined text-[18px]">bookmark_border</span> {processando ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>
      </header>

      {/* 2. Hero */}
      <section className={`${CARD} p-6 md:p-8 mb-8 relative overflow-hidden`}>
        <div className="absolute -right-24 -top-24 w-72 h-72 bg-primary-container/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-64 h-64 bg-secondary-container/20 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <span className="text-label-sm font-label-sm tracking-wider uppercase text-outline">Etapa Administrativa</span>
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-outline-variant" />
              <span className={`text-label-sm font-label-sm px-3 py-1 rounded-full inline-flex items-center gap-1 ${statusPill.cls}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${statusPill.ponto}`} /> {statusPill.txt}
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-surface-container-low p-1 rounded-full text-xs">
              {([['aguardando', 'Aguardando', 'bg-primary-container text-primary'], ['fez_a_prova', 'Realizado ✓', 'bg-secondary-container text-secondary'], ['nao_fez', 'Não se aplica', 'bg-surface-container-high text-outline']] as const).map(([valor, rotulo, ativo]) => (
                <button key={valor} type="button" disabled={processando} onClick={() => mudarSituacao(valor)} className={`font-bold px-3 py-1 rounded-full transition-colors ${situacao === valor ? `${ativo} shadow-sm` : 'text-on-surface-variant hover:bg-surface-container'}`}>{rotulo}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-surface-container">
            <div className="max-w-2xl">
              <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface mb-2 tracking-tight">{nomeFase}</h1>
              {editandoPeriodo ? (
                <div className="flex flex-wrap items-end gap-3 mt-2">
                  <label className="text-xs text-outline">Início<input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="block mt-1 bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm text-on-surface" /></label>
                  <label className="text-xs text-outline">Término<input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="block mt-1 bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm text-on-surface" /></label>
                  <label className="text-xs text-outline">Hora limite<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className="block mt-1 bg-surface-container-low border-0 rounded-2xl px-3 py-2 text-sm text-on-surface" /></label>
                  <button type="button" onClick={salvarTudo} disabled={processando} className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">Salvar</button>
                  <button type="button" onClick={() => { setEditandoPeriodo(false); setInicio(fase.data_inicio || ''); setFim(fase.data_fase || ''); setHora(fase.hora_limite || ''); }} className="px-3 py-2 rounded-full text-xs font-bold text-on-surface-variant">Cancelar</button>
                </div>
              ) : (
                <p className="text-body-md text-on-surface-variant flex items-center gap-2 flex-wrap">
                  <span className="material-symbols-outlined text-outline text-[20px]">calendar_month</span>
                  {fase.data_fase ? (
                    <span>Prazo: {fase.data_inicio && <><strong className="text-on-surface font-semibold">{formatDate(fase.data_inicio)}</strong> → </>}<strong className="text-on-surface font-semibold">{formatDate(fase.data_fase)}</strong>{fase.hora_limite && ` (${fase.hora_limite.replace(':', 'h')})`}</span>
                  ) : <span>Sem prazo cadastrado</span>}
                  <button type="button" onClick={() => setEditandoPeriodo(true)} className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-sm">edit</span> {fase.data_fase ? 'Editar período' : 'Cadastrar prazo'}
                  </button>
                </p>
              )}
            </div>
            <div className="flex flex-col sm:items-end">
              <span className={`text-headline-lg-mobile md:text-headline-lg font-headline-lg font-extrabold tracking-tight ${corContagem}`}>{realizado ? 'Etapa concluída' : contagem}</span>
              {realizado && dias !== null && <span className="text-xs text-outline">{dias >= 0 ? contagem : 'Prazo encerrado'}</span>}
            </div>
          </div>

          <div className="pt-6 pb-4">
            {pctPeriodo !== null ? (
              <>
                <div className="flex items-center justify-between text-xs text-outline mb-2 gap-2 flex-wrap">
                  <span>Início: <strong>{formatDate(fase.data_inicio!)}</strong></span>
                  <span className="text-primary font-bold">{pctPeriodo}% do período transcorrido</span>
                  <span>Término: <strong>{formatDate(fase.data_fase!)}</strong>{fase.hora_limite ? ` (${fase.hora_limite.replace(':', 'h')})` : ''}</span>
                </div>
                <div className="w-full bg-surface-container-high rounded-full h-3 overflow-hidden p-0.5">
                  <div className="bg-primary h-full rounded-full transition-all duration-500 ease-out" style={{ width: `${pctPeriodo}%` }} />
                </div>
              </>
            ) : (
              <p className="text-xs text-outline">
                {fase.data_fase ? 'Informe o início do prazo em "Editar período" para ver quanto do período já passou.' : 'Cadastre o prazo para acompanhar a contagem.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4">
            <button type="button" disabled={processando} onClick={() => mudarSituacao(realizado ? 'aguardando' : 'fez_a_prova')} className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-label-sm font-label-sm shadow-sm hover:opacity-95 active:scale-95 transition-all disabled:opacity-50 ${realizado ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary'}`}>
              <span className="material-symbols-outlined text-[18px]">check_circle</span> {realizado ? 'Realizado (desmarcar)' : 'Marcar como Realizado'}
            </button>
            <button type="button" disabled={processando} onClick={() => mudarSituacao(naoSeAplica ? 'aguardando' : 'nao_fez')} className="inline-flex items-center justify-center gap-2 border border-outline text-on-surface-variant px-5 py-2.5 rounded-full text-label-sm font-label-sm hover:bg-surface-container-low active:scale-95 transition-all disabled:opacity-50">
              <span className="material-symbols-outlined text-[18px]">block</span> {naoSeAplica ? 'Não se aplica (desmarcar)' : 'Não se aplica'}
            </button>
          </div>
        </div>
      </section>

      {/* 3. Grade principal */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Passo a passo */}
          <section className={`${CARD} p-6 md:p-7`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-primary text-[24px]">checklist_rtl</span>
                <h2 className="font-headline-md text-headline-md font-bold text-on-surface">Passo a Passo da Etapa</h2>
              </div>
              {passos.length > 0 && (
                <span className="bg-secondary-container text-secondary text-label-sm font-label-sm px-3 py-1 rounded-full">{concluidos} de {passos.length} passos concluídos</span>
              )}
            </div>
            {passos.length > 0 && (
              <div className="w-full bg-surface-container-high rounded-full h-1.5 mb-6 overflow-hidden">
                <div className="bg-secondary h-full rounded-full transition-all duration-300" style={{ width: `${Math.round((concluidos / passos.length) * 100)}%` }} />
              </div>
            )}
            {passos.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-outline-variant text-center space-y-3">
                <p className="text-sm text-on-surface-variant">Nenhum passo cadastrado. Monte o seu passo a passo ou comece pelos passos sugeridos para esta etapa.</p>
                <button type="button" onClick={usarSugeridos} className="px-4 py-2 rounded-full bg-primary-container text-on-primary-container text-xs font-bold inline-flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">auto_awesome</span> Usar passos sugeridos
                </button>
              </div>
            ) : (
              <ul className="space-y-3">
                {passos.map((p) => {
                  const feito = !!p.concluido_em;
                  return (
                    <li key={p.id} className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl transition-colors ${feito ? 'bg-surface-container-low/60 hover:bg-surface-container-low' : 'bg-surface-container-lowest border border-outline-variant/50 hover:border-primary/40'}`}>
                      <label className="flex items-start gap-3 cursor-pointer select-none grow">
                        <input type="checkbox" checked={feito} onChange={() => alternarPasso(p)} className="mt-1 h-5 w-5 rounded-lg text-primary focus:ring-primary/30 border-outline-variant" />
                        <div className="space-y-0.5">
                          <p className={`text-body-md ${feito ? 'text-on-surface-variant line-through' : 'text-on-surface font-semibold'}`}>{p.texto}</p>
                          {feito ? (
                            <span className="inline-flex items-center gap-1 text-xs text-secondary font-semibold">
                              <span className="material-symbols-outlined text-[14px]">done</span> Concluído em {formatDate(p.concluido_em!)}
                            </span>
                          ) : p.data_limite ? (
                            <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold">
                              <span className="material-symbols-outlined text-[14px]">schedule</span> Data limite: {formatDate(p.data_limite)}
                            </span>
                          ) : null}
                        </div>
                      </label>
                      <button type="button" onClick={() => removerPasso(p)} aria-label="Excluir passo" className="opacity-40 hover:opacity-100 text-outline hover:text-error transition-opacity p-1 rounded-full hover:bg-surface-container">
                        <span className="material-symbols-outlined text-[18px]">close</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <form className="mt-5 pt-4 border-t border-surface-container flex flex-col sm:flex-row gap-2" onSubmit={(e) => { e.preventDefault(); adicionarPasso(); }}>
              <input value={novoPasso} onChange={(e) => setNovoPasso(e.target.value)} className="grow bg-surface-container-low border-0 focus:ring-2 focus:ring-primary/30 text-on-surface placeholder:text-outline text-body-md rounded-2xl px-4 py-2.5" placeholder="+ Adicionar novo passo a esta etapa..." type="text" />
              <button type="submit" disabled={!novoPasso.trim()} className="inline-flex items-center justify-center gap-1 bg-surface-container text-on-surface hover:bg-surface-container-high px-5 py-2.5 rounded-full text-label-sm font-label-sm active:scale-95 transition-all disabled:opacity-50">
                <span className="material-symbols-outlined text-[18px]">add</span> Adicionar
              </button>
            </form>
          </section>

          {/* Anotações & Comprovantes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className={`${CARD} p-6 flex flex-col justify-between`}>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-[20px]">edit_note</span>
                    <h3 className="font-headline-md text-[18px] md:text-[20px] font-bold text-on-surface">Anotações Livres</h3>
                  </div>
                  {!anotacoesAlteradas && anotacoesSalvas && (
                    <span className="bg-secondary-container/60 text-secondary text-label-sm font-label-sm px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">check</span> Salvo
                    </span>
                  )}
                </div>
                <p className="text-xs text-outline mb-3">Guarde números de autenticação, código de barras e observações:</p>
                <textarea value={anotacoes} onChange={(e) => setAnotacoes(e.target.value)} rows={5} placeholder="Insira dados bancários, linha digitável ou protocolos..." className="w-full bg-surface-container-low border-0 text-on-surface text-body-md rounded-2xl p-3.5 focus:ring-2 focus:ring-secondary/40 resize-none" />
              </div>
              <div className="flex items-center justify-between pt-4 mt-2">
                <span className="text-xs text-outline">{anotacoes.length} caracteres{anotacoesAlteradas ? ' · não salvo' : ''}</span>
                <button type="button" onClick={salvarTudo} disabled={processando || !anotacoesAlteradas} className="inline-flex items-center gap-1 bg-primary text-on-primary text-label-sm font-label-sm px-4 py-2 rounded-full hover:opacity-95 active:scale-95 transition-all disabled:opacity-50">
                  Salvar anotações
                </button>
              </div>
            </div>

            <div className={`${CARD} p-6 flex flex-col justify-between`}>
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-[20px]">attach_file</span>
                    <h3 className="font-headline-md text-[18px] md:text-[20px] font-bold text-on-surface">Comprovantes Anexados</h3>
                  </div>
                  <span className="text-label-sm font-label-sm text-outline">{totalArquivos} {totalArquivos === 1 ? 'arquivo' : 'arquivos'}</span>
                </div>
                <div className="space-y-2 mb-4">
                  {comprovantes.map((c) => (
                    <div key={c.id} className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/40 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <div className="w-9 h-9 rounded-full bg-primary-container text-primary flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[20px]">{/\.(png|jpe?g|webp)$/i.test(c.nome_arquivo) ? 'image' : 'picture_as_pdf'}</span>
                        </div>
                        <div className="truncate">
                          <p className="text-sm text-on-surface truncate font-semibold">{c.nome_arquivo}</p>
                          <p className="text-xs text-outline">{[tamanhoLegivel(c.tamanho_bytes), formatDate(c.created_at.slice(0, 10))].filter(Boolean).join(' • ')}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a href={c.arquivo_url} target="_blank" rel="noreferrer" aria-label="Visualizar comprovante" className="p-1.5 text-outline hover:text-primary rounded-full hover:bg-surface-container">
                          <span className="material-symbols-outlined text-[18px]">visibility</span>
                        </a>
                        <a href={c.arquivo_url} download={c.nome_arquivo} aria-label="Baixar comprovante" className="p-1.5 text-outline hover:text-primary rounded-full hover:bg-surface-container">
                          <span className="material-symbols-outlined text-[18px]">download</span>
                        </a>
                        <button type="button" onClick={() => removerComprovante(c)} aria-label="Excluir comprovante" className="p-1.5 text-outline hover:text-error rounded-full hover:bg-surface-container">
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                  {anexos.map((a) => (
                    <a key={a.id} href={a.arquivo_url} target="_blank" rel="noreferrer" className="p-3 rounded-2xl bg-surface-container-low border border-outline-variant/40 flex items-center gap-3 hover:bg-surface-container">
                      <div className="w-9 h-9 rounded-full bg-tertiary-container text-tertiary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[20px]">folder_open</span>
                      </div>
                      <div className="truncate flex-1">
                        <p className="text-sm text-on-surface truncate font-semibold">Anexo da fase ({a.tipo_anexo.replace(/_/g, ' ')})</p>
                        <p className="text-xs text-outline">{formatDate(a.created_at.slice(0, 10))}</p>
                      </div>
                      <span className="material-symbols-outlined text-outline text-[18px]">visibility</span>
                    </a>
                  ))}
                </div>
                <label className={`block border-2 border-dashed border-outline-variant/70 hover:border-primary/60 rounded-2xl p-4 text-center cursor-pointer transition-colors bg-surface-container-lowest ${enviando ? 'opacity-60 pointer-events-none' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); enviarComprovante(e.dataTransfer.files?.[0]); }}>
                  <span className="material-symbols-outlined text-outline text-[28px] mb-1">cloud_upload</span>
                  <p className="text-label-sm font-label-sm text-on-surface font-semibold">{enviando ? 'Enviando...' : 'Arraste o comprovante ou clique para enviar'}</p>
                  <p className="text-[11px] text-outline mt-0.5">Suporta PDF, PNG ou JPG (até 10MB)</p>
                  <input ref={arquivoRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => enviarComprovante(e.target.files?.[0])} />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna direita */}
        <aside className="lg:col-span-4 space-y-6">
          <div className={`${CARD} p-6`}>
            <div className="flex items-center gap-2 mb-3">
              <span className="material-symbols-outlined text-primary text-[22px]">public</span>
              <h3 className="font-headline-md text-[18px] font-bold text-on-surface">Portal Oficial</h3>
            </div>
            <div className="space-y-2 mb-5">
              <div className="p-3 bg-surface-container-low rounded-2xl">
                <p className="text-xs text-outline font-label-sm uppercase">Banca Organizadora</p>
                <p className="text-body-md font-bold text-on-surface">{concurso?.banca || 'Não informada'}</p>
              </div>
              <div className="p-3 bg-surface-container-low rounded-2xl">
                <p className="text-xs text-outline font-label-sm uppercase">Página do Concurso</p>
                <p className="text-xs text-on-surface-variant truncate">{dominio || 'Sem link cadastrado no concurso'}</p>
              </div>
            </div>
            {concurso?.link_oficial ? (
              <a href={concurso.link_oficial} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 bg-surface-container-low text-primary font-bold rounded-full py-2.5 px-4 w-full hover:bg-primary-container/30 active:scale-95 transition-all text-sm">
                Acessar portal <span className="material-symbols-outlined text-[16px]">open_in_new</span>
              </a>
            ) : (
              <Link href={`/estudo/${params.id}`} className="inline-flex items-center justify-center gap-2 bg-surface-container-low text-on-surface-variant font-bold rounded-full py-2.5 px-4 w-full text-sm">
                Cadastrar link no concurso
              </Link>
            )}
          </div>

          <LembretesFase faseId={fase.id} dataFase={fase.data_fase} className={`${CARD} p-6`} />

          <div className="rounded-[2rem] p-6 bg-surface-container-low border border-outline-variant/30">
            <div className="flex items-center gap-2 mb-2 text-primary">
              <span className="material-symbols-outlined text-[22px]">tips_and_updates</span>
              <h3 className="font-headline-md text-[18px] font-bold text-primary">Dica</h3>
            </div>
            <p className="text-sm text-on-surface-variant leading-relaxed">{dicaDaEtapa(fase.tipo_fase, dias)}</p>
          </div>
        </aside>
      </div>

      {/* 4. Linha do tempo */}
      <LinhaTempoPrazos concursoId={params.id} cargoId={params.cargoId} atual={fase} anterior={vizinhas.anterior} proxima={vizinhas.proxima} className="mt-8" />
    </div>
  );
}
