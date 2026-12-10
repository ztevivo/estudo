'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { formatDate, hojeISOLocal, diasEntreHojeE } from '@/lib/utils/format';
import { getConcursoById, getCargos, deleteCargo, duplicateCargo, getEditalVersoes, getProgressoConcurso, getFases, marcarInscricaoPaga, getAlertasConcurso, getPlanoAtivo } from '@/lib/supabase/estudo';
import type { ProgressoConcurso } from '@/lib/supabase/estudo';
import type { Concurso, Cargo, Fase } from '@/types/estudo';
import { useEntitlements } from '@/lib/context/EntitlementsContext';
import { listarCatalogo, publicarNoCatalogo } from '@/lib/supabase/estudo-catalogo';

const STATUS_LABEL: Record<string, string> = {
  avaliando: 'Avaliando',
  vou_fazer: 'Vou fazer',
  nao_vou_fazer: 'Não vou fazer',
  passado: 'Concurso passado',
};

/** Pedido em 17/set/2026: link direto pro site oficial da
 *  banca organizadora, quando ela bate com uma das mais conhecidas.
 *  Lista deliberadamente pequena e conferida uma por uma — bancas
 *  fora daqui continuam como texto simples, nunca um link chutado. */
const BANCA_URL: Record<string, string> = {
  fcc: 'https://www.fcc.org.br',
  cebraspe: 'https://www.cebraspe.org.br',
  cespe: 'https://www.cebraspe.org.br',
  vunesp: 'https://www.vunesp.com.br',
  fgv: 'https://fgv.br',
  ibfc: 'https://www.ibfc.org.br',
  idecan: 'https://www.idecan.org.br',
  fundatec: 'https://www.fundatec.org.br',
  cesgranrio: 'https://www.cesgranrio.org.br',
  iades: 'https://www.iades.com.br',
  aocp: 'https://www.institutoaocp.org.br',
  'instituto aocp': 'https://www.institutoaocp.org.br',
  consulplan: 'https://www.institutoconsulplan.org.br',
  quadrix: 'https://www.quadrix.org.br',
};

function urlDaBanca(nomeBanca: string | null | undefined): string | null {
  if (!nomeBanca) return null;
  return BANCA_URL[nomeBanca.trim().toLowerCase()] || null;
}

/** Vencimento do boleto da inscrição (24/set/2026) — antes era "Prévia".
 *  Paga: verde. Vence em até 3 dias: âmbar. Vencida sem pagar: vermelho.
 *  Sem data cadastrada: atalho para cadastrar. Clique marca/desmarca paga. */
function SituacaoPagamento({ concurso, onMudou, vencimentoFluxo }: { concurso: Concurso; onMudou: (c: Concurso) => void; vencimentoFluxo: string | null }) {
  const [salvando, setSalvando] = useState(false);
  const venc = concurso.data_vencimento_inscricao || vencimentoFluxo;
  const doFluxo = !concurso.data_vencimento_inscricao && !!vencimentoFluxo;
  async function alternarPaga() {
    setSalvando(true);
    try {
      onMudou(await marcarInscricaoPaga(concurso, !concurso.inscricao_paga));
    } catch (err) {
      console.error('Erro marcando inscrição paga:', err);
      alert('Não deu pra salvar agora.');
    } finally {
      setSalvando(false);
    }
  }
  if (!venc && !concurso.inscricao_paga) {
    return <Link href={`/estudo/${concurso.id}/editar`} className="text-[10px] font-bold px-2 py-0.5 rounded-md border border-dashed border-gray-300 text-gray-500 hover:text-indigo-600 shrink-0">Informar vencimento</Link>;
  }
  if (concurso.inscricao_paga) {
    return <button type="button" disabled={salvando} onClick={alternarPaga} title="Clique para desmarcar" className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70 shrink-0 inline-flex items-center gap-0.5"><span className="material-symbols-outlined text-[12px]">check</span> Paga</button>;
  }
  const dias = diasEntreHojeE(venc!);
  const cls = dias < 0 ? 'bg-red-50 text-red-700 border-red-200' : dias <= 3 ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-700 border-emerald-200/70';
  const texto = dias < 0 ? `Venceu em ${formatDate(venc!).slice(0, 5)}` : dias === 0 ? 'Vence hoje' : dias <= 3 ? `Vence em ${dias} dia${dias === 1 ? '' : 's'}` : `Pagável até ${formatDate(venc!).slice(0, 5)}`;
  return (
    <span className="inline-flex flex-col items-end gap-0.5 shrink-0">
      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${cls}`} title={doFluxo ? 'Data tirada do fluxo do concurso' : undefined}>{texto}{doFluxo ? ' · fluxo' : ''}</span>
      <button type="button" disabled={salvando} onClick={alternarPaga} className="text-[10px] text-indigo-600 font-semibold hover:underline">marcar como paga</button>
    </span>
  );
}

/** Catálogo padrão (02/out/2026). Admin, no concurso ORIGINAL: publica,
 *  marca atualização ou tira do catálogo. Quem importou recebeu uma cópia
 *  — mudanças posteriores só chegam a quem importar de novo. */
function PainelCatalogoAdmin({ concurso, onMudou }: { concurso: Concurso; onMudou: () => Promise<void> }) {
  const [salvando, setSalvando] = useState(false);
  const publicado = !!concurso.catalogo_publicado;
  async function executar(publicar: boolean) {
    if (!publicar && !window.confirm(`Tirar "${concurso.nome}" do catálogo?\n\nNovos usuários deixam de ver o concurso. Quem já importou continua com a cópia dele.`)) return;
    setSalvando(true);
    try {
      await publicarNoCatalogo(concurso.id, publicar);
      await onMudou();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Não deu pra salvar agora.');
    } finally {
      setSalvando(false);
    }
  }
  const quando = (d: string | null | undefined) => (d ? formatDate(d) : '—');
  return (
    <section className="mb-7 bg-surface-container-lowest rounded-2xl p-5 border border-secondary-container estudo-shadow flex flex-col md:flex-row md:items-center gap-4">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <div className="w-10 h-10 rounded-full bg-secondary-container text-secondary flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined">library_books</span>
        </div>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline font-bold text-sm text-on-surface">Catálogo padrão</h2>
            {publicado ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                Publicado em {quando(concurso.catalogo_publicado_em)} · Atualizado em {quando(concurso.catalogo_atualizado_em)}
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px] font-bold">
                Não publicado{concurso.catalogo_publicado_em ? ` · já esteve no catálogo (${quando(concurso.catalogo_publicado_em)})` : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-on-surface-variant">
            Concursos cadastrados pelo admin entram no catálogo automaticamente. Quem importar recebe uma cópia; mudanças feitas depois só chegam a quem importar a partir daí — use “Atualizar no catálogo” para avisar quem já importou.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 shrink-0">
        {publicado ? (
          <>
            <button type="button" disabled={salvando} onClick={() => executar(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-90 disabled:opacity-50">
              <span className="material-symbols-outlined text-base">sync</span> Atualizar no catálogo
            </button>
            <button type="button" disabled={salvando} onClick={() => executar(false)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-error text-xs font-bold disabled:opacity-50">
              <span className="material-symbols-outlined text-base">unpublished</span> Tirar do catálogo
            </button>
          </>
        ) : (
          <button type="button" disabled={salvando} onClick={() => executar(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-90 disabled:opacity-50">
            <span className="material-symbols-outlined text-base">publish</span> Publicar no catálogo
          </button>
        )}
      </div>
    </section>
  );
}

export default function DetalheConcursoPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [qtdRetificacoes, setQtdRetificacoes] = useState(0);
  const [progresso, setProgresso] = useState<ProgressoConcurso | null>(null);
  const [fasesPorCargo, setFasesPorCargo] = useState<Record<string, Fase[]>>({});
  const [alertasAbertos, setAlertasAbertos] = useState(0);
  const [planosPorCargo, setPlanosPorCargo] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [menuCargoId, setMenuCargoId] = useState<string | null>(null);
  const [processandoCargo, setProcessandoCargo] = useState<string | null>(null);
  const { isAdmin } = useEntitlements();
  /** Cópia importada: data da versão mais nova do original no catálogo, se houver. */
  const [versaoNovaCatalogo, setVersaoNovaCatalogo] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [c, cg, versoes, prog] = await Promise.all([
      getConcursoById(params.id),
      getCargos(params.id),
      getEditalVersoes(params.id),
      getProgressoConcurso(params.id),
    ]);
    setConcurso(c);
    setCargos(cg);
    setQtdRetificacoes(versoes.length);
    setProgresso(prog);
    setLoading(false);
    // Fases de cada cargo, para o card "Fases Cadastradas" (dado real).
    const listas = await Promise.all(cg.map((x) => getFases(x.id)));
    setFasesPorCargo(Object.fromEntries(cg.map((x, i) => [x.id, listas[i]])));
    setAlertasAbertos((await getAlertasConcurso(params.id)).filter((a) => !a.resolvido).length);
    const planos = await Promise.all(cg.map((x) => getPlanoAtivo(x.id)));
    setPlanosPorCargo(Object.fromEntries(cg.map((x, i) => [x.id, !!planos[i]])));
  }, [params.id]);

  useEffect(() => { carregar(); }, [carregar]);

  const recarregarConcurso = useCallback(async () => {
    setConcurso(await getConcursoById(params.id));
  }, [params.id]);

  const origemCatalogo = concurso?.origem_catalogo_id ?? null;
  const importadoEm = concurso?.origem_catalogo_importado_em ?? null;
  useEffect(() => {
    if (!origemCatalogo) { setVersaoNovaCatalogo(null); return; }
    let ativo = true;
    listarCatalogo()
      .then((lista) => {
        const original = lista.find((x) => x.id === origemCatalogo);
        const novo = original?.atualizado_em && importadoEm && new Date(original.atualizado_em).getTime() > new Date(importadoEm).getTime();
        if (ativo) setVersaoNovaCatalogo(novo ? original!.atualizado_em : null);
      })
      .catch(() => { if (ativo) setVersaoNovaCatalogo(null); });
    return () => { ativo = false; };
  }, [origemCatalogo, importadoEm]);

  useEffect(() => {
    if (!menuCargoId) return;
    const fechar = () => setMenuCargoId(null);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuCargoId]);

  async function handleDuplicarCargo(cg: Cargo) {
    setMenuCargoId(null);
    setProcessandoCargo(cg.id);
    try {
      await duplicateCargo(cg);
      await carregar();
    } catch (err) {
      console.error('Erro ao duplicar cargo:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoCargo(null);
    }
  }

  async function handleExcluirCargo(cg: Cargo) {
    setMenuCargoId(null);
    if (!confirm(`Excluir o cargo "${cg.nome_cargo}"? Isso apaga também as fases e anexos dele.`)) return;
    setProcessandoCargo(cg.id);
    try {
      await deleteCargo(cg.id);
      await carregar();
    } catch (err) {
      console.error('Erro ao excluir cargo:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessandoCargo(null);
    }
  }

  if (loading) {
    return <div className="pt-6 max-w-6xl mx-auto"><div className="animate-pulse h-72 bg-surface-container-high rounded-3xl" /></div>;
  }

  if (!concurso) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Concurso não encontrado</p>
        <Button variant="primary" onClick={() => router.push('/estudo')}>Voltar</Button>
      </div>
    );
  }

  const percentual = progresso && progresso.topicosTotal > 0 ? Math.round((progresso.topicosEstudados / progresso.topicosTotal) * 100) : 0;
  const circunferencia = 2 * Math.PI * 40;
  const offset = circunferencia - (percentual / 100) * circunferencia;
  const hoje = hojeISOLocal();

  // Situações calculadas a partir das datas reais (redesign Stitch, 24/set/2026).
  const situacaoEdital = !concurso.data_publicacao_edital ? null : concurso.data_publicacao_edital <= hoje
    ? { texto: 'Lançado', cls: 'bg-teal-50 text-teal-700 border-teal-100/80' }
    : { texto: 'Previsto', cls: 'bg-stone-50 text-stone-600 border-stone-200' };
  const ini = concurso.data_inscricao_inicio;
  const fim = concurso.data_inscricao_fim;
  const situacaoInscricao = !ini && !fim ? null
    : fim && hoje > fim ? { texto: 'Encerradas', cls: 'bg-stone-50 text-stone-600 border-stone-200' }
    : ini && hoje < ini ? { texto: 'Em breve', cls: 'bg-amber-50 text-amber-700 border-amber-200/60' }
    : { texto: 'Abertas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/70' };
  const bancaUrl = urlDaBanca(concurso.banca);
  // Valor da inscrição: o do concurso; se não houver, o dos cargos (é
  // onde a maioria dos editais põe — cada cargo pode ter o seu).
  const moeda = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const valoresCargos = Array.from(new Set(cargos.map((c) => c.valor_inscricao).filter((v): v is number => v != null).map(Number))).sort((a, b) => a - b);
  const textoTaxa = concurso.valor_inscricao != null
    ? moeda(Number(concurso.valor_inscricao))
    : valoresCargos.length === 1 ? moeda(valoresCargos[0])
    : valoresCargos.length > 1 ? `${moeda(valoresCargos[0])} a ${moeda(valoresCargos[valoresCargos.length - 1])}`
    : null;
  // Vencimento vindo do fluxo do concurso (ex.: "Último dia para pagamento
  // do valor da inscrição") quando não há data cadastrada no concurso.
  const vencimentoDoFluxo = Object.values(fasesPorCargo).flat()
    .filter((f) => f.data_fase && /pagamento/i.test(f.tipo_fase) && /inscri/i.test(f.tipo_fase))
    .map((f) => f.data_fase!).sort()[0] || null;
  const origemTaxa = concurso.valor_inscricao == null && valoresCargos.length > 1 ? 'varia por cargo' : null;
  const periodoInscricao = ini || fim
    ? `${ini ? formatDate(ini).slice(0, 5) : '—'} até ${fim ? formatDate(fim) : '—'}`
    : '—';

  return (
    <div className="pt-6 pb-10 max-w-6xl mx-auto">
      {/* Barra de ações */}
      <div className="flex items-center justify-between mb-5 gap-3">
        <Link href="/estudo" className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-indigo-600 transition-colors group">
          <span className="material-symbols-outlined text-base text-gray-500 group-hover:-translate-x-0.5 transition-transform">arrow_back</span> Voltar para Meus Concursos
        </Link>
        <Link href={`/estudo/${concurso.id}/editar`} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200/80 text-gray-700 font-semibold text-xs sm:text-sm transition-all shadow-sm border border-gray-200/50">
          <span className="material-symbols-outlined text-base text-gray-600">edit</span> Editar Concurso
        </Link>
      </div>

      {/* Cartão panorâmico */}
      <section className="bg-white rounded-3xl border border-[#f0edf2] shadow-[0_12px_36px_-8px_rgba(45,35,66,0.05),0_0_1px_1px_rgba(226,222,233,0.65)] overflow-hidden relative mb-7" style={{ background: 'radial-gradient(circle at 10% 20%, rgba(254,243,199,0.45) 0%, rgba(255,255,255,1) 65%)' }}>
        <div className="p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Identificação */}
            <div className="lg:col-span-5 flex flex-col justify-between">
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-amber-50 via-orange-50 to-amber-100/80 border border-amber-200/80 flex items-center justify-center shrink-0 shadow-sm relative overflow-hidden">
                  {concurso.imagem_url ? (
                    <img src={concurso.imagem_url} alt={concurso.nome} className="w-full h-full object-cover" />
                  ) : (
                    <span className="material-symbols-outlined text-4xl text-amber-700">account_balance</span>
                  )}
                  {concurso.status_interesse === 'vou_fazer' && (
                    <span className="absolute top-1 right-1 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-white ring-1 ring-emerald-200" title="Você vai fazer este concurso" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  {concurso.orgao && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200/70 text-[10px] font-extrabold tracking-wider text-amber-900 uppercase">{concurso.orgao}</span>
                  )}
                  <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight mt-1 leading-snug">{concurso.nome}</h1>
                  <div className="flex flex-wrap items-center gap-2 mt-2.5">
                    {concurso.banca && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gray-50 border border-gray-200/80 text-xs font-semibold text-gray-700">
                        <span className="material-symbols-outlined text-sm text-gray-500">apartment</span> Banca:{' '}
                        {bancaUrl ? <a href={bancaUrl} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">{concurso.banca}</a> : concurso.banca}
                      </span>
                    )}
                    <span className="inline-flex items-center px-3 py-1 rounded-xl bg-[#fbebed] border border-pink-200/80 text-xs font-bold text-[#bb4d72] uppercase">{STATUS_LABEL[concurso.status_interesse]}</span>
                    {concurso.origem_catalogo_id && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gray-50 border border-gray-200/80 text-[11px] font-semibold text-gray-500" title="Este concurso veio pronto do catálogo padrão">
                        <span className="material-symbols-outlined text-sm">library_books</span>
                        Importado do catálogo{concurso.origem_catalogo_importado_em ? ` em ${formatDate(concurso.origem_catalogo_importado_em)}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-4 leading-relaxed hidden sm:block">Acompanhe as datas, o progresso no conteúdo programático e cada cargo deste concurso.</p>
            </div>

            {/* Datas */}
            <div className="lg:col-span-4 flex flex-col justify-center gap-3">
              <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-sm border border-gray-100 shadow-sm flex items-center justify-between gap-2 hover:border-gray-200 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-teal-600 shrink-0"><span className="material-symbols-outlined text-xl">event_available</span></div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-semibold text-gray-500">Edital Publicado</span>
                    <span className="block text-sm font-bold text-gray-900">{concurso.data_publicacao_edital ? formatDate(concurso.data_publicacao_edital) : '—'}</span>
                  </div>
                </div>
                {situacaoEdital && <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${situacaoEdital.cls}`}>{situacaoEdital.texto}</span>}
              </div>
              <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-sm border border-gray-100 shadow-sm flex items-center justify-between gap-2 hover:border-gray-200 transition-colors">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-pink-50 border border-pink-100 flex items-center justify-center text-pink-500 shrink-0"><span className="material-symbols-outlined text-xl">how_to_reg</span></div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-semibold text-gray-500">Período de Inscrição</span>
                    <span className="block text-xs sm:text-sm font-bold text-gray-900">{periodoInscricao}</span>
                  </div>
                </div>
                {situacaoInscricao && <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${situacaoInscricao.cls}`}>{situacaoInscricao.texto}</span>}
              </div>
              {textoTaxa && (
                <div className="p-3.5 rounded-2xl bg-white/80 backdrop-blur-sm border border-gray-100 shadow-sm flex items-center justify-between gap-2 hover:border-gray-200 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0"><span className="material-symbols-outlined text-xl">payments</span></div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-gray-500">Taxa de Inscrição</span>
                      <span className="block text-xs sm:text-sm font-bold text-gray-900">{textoTaxa}{origemTaxa && <span className="font-normal text-gray-500 text-[11px]"> · {origemTaxa}</span>}</span>
                    </div>
                  </div>
                  <SituacaoPagamento concurso={concurso} onMudou={(c) => { setConcurso(c); carregar(); }} vencimentoFluxo={vencimentoDoFluxo} />
                </div>
              )}
            </div>

            {/* Meta & contagem */}
            <div className="lg:col-span-3 bg-white/90 backdrop-blur-sm rounded-2xl p-4 border border-indigo-50/80 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <span className="text-xs font-bold text-gray-800">Meta &amp; Contagem</span>
                {progresso?.diasAteProva != null && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[11px] border border-indigo-100 flex items-center gap-1" title="Dias até a próxima prova">
                    <span className="material-symbols-outlined text-[13px] text-indigo-500">schedule</span>
                    {progresso.diasAteProva === 0 ? 'Hoje' : `${progresso.diasAteProva} dia${progresso.diasAteProva === 1 ? '' : 's'}`}
                  </span>
                )}
              </div>
              <div className="py-2 flex items-center justify-center gap-4">
                <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" fill="transparent" r="40" stroke="#f1ecfa" strokeWidth="12" />
                    <circle cx="50" cy="50" fill="transparent" r="40" stroke="#8b5cf6" strokeWidth="12" strokeLinecap="round" strokeDasharray={circunferencia} strokeDashoffset={offset} style={{ transition: 'stroke-dashoffset 0.6s ease' }} />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-base font-extrabold text-gray-900 leading-none">{percentual}%</span>
                    <span className="text-[9px] font-semibold text-gray-500">Concluído</span>
                  </div>
                </div>
                <div className="text-left">
                  <span className="text-[11px] font-semibold text-gray-500 block">Tópicos ativos</span>
                  <span className="text-sm font-extrabold text-gray-800">{progresso?.topicosEstudados ?? 0} / {progresso?.topicosTotal ?? 0}</span>
                  <span className="text-[10px] text-indigo-600 font-medium block mt-0.5">{(progresso?.topicosTotal ?? 0) === 0 ? 'Cadastre o conteúdo programático' : percentual === 0 ? 'Pronto para iniciar' : percentual >= 100 ? 'Conteúdo completo' : 'Em andamento'}</span>
                </div>
              </div>
              <div className="pt-1">
                <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden"><div className="bg-indigo-500 h-2 rounded-full transition-all duration-500" style={{ width: `${percentual}%` }} /></div>
              </div>
            </div>
          </div>
        </div>

        {/* Ações */}
        <div className="bg-gray-50/80 border-t border-[#f0edf2] px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {concurso.link_oficial && (
              <a href={concurso.link_oficial} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-primary hover:opacity-90 text-on-primary text-xs sm:text-sm font-bold transition-all shadow-sm">
                <span className="material-symbols-outlined text-base">open_in_new</span> Link Oficial do Edital
              </a>
            )}
            <Link href={`/estudo/${concurso.id}/edital`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold transition-colors border border-gray-200/70">
              <span className="material-symbols-outlined text-sm text-gray-500">history</span> Retificações ({qtdRetificacoes})
            </Link>
            <Link href={`/estudo/questoes?concursoId=${concurso.id}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold transition-colors border border-gray-200/70">
              <span className="material-symbols-outlined text-sm text-gray-500">quiz</span> Questões deste Concurso
            </Link>
            <Link href={`/estudo/${concurso.id}/locais-prova`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold transition-colors border border-gray-200/70">
              <span className="material-symbols-outlined text-sm text-indigo-500">location_on</span> Locais de Prova &amp; Alertas
              {alertasAbertos > 0 && <span className="px-1.5 py-0.5 rounded-full bg-red-50 text-red-700 text-[10px] font-bold">{alertasAbertos}</span>}
            </Link>
          </div>
        </div>
      </section>

      {isAdmin && !concurso.origem_catalogo_id && <PainelCatalogoAdmin concurso={concurso} onMudou={recarregarConcurso} />}

      {concurso.origem_catalogo_id && versaoNovaCatalogo && (
        <div className="mb-7 rounded-2xl p-4 bg-amber-50 border border-amber-200 flex items-start gap-3">
          <span className="material-symbols-outlined text-amber-700">new_releases</span>
          <p className="text-sm text-amber-900 m-0">
            O catálogo tem uma versão mais nova deste concurso (atualizada em {formatDate(versaoNovaCatalogo)}).
          </p>
        </div>
      )}

      {/* Cargos */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100/80 text-indigo-700 flex items-center justify-center"><span className="material-symbols-outlined text-lg">work</span></div>
              <h2 className="text-lg font-bold text-gray-900 tracking-tight">Cargos Disponíveis ({cargos.length})</h2>
            </div>
            <p className="text-xs text-gray-600 mt-1 ml-10">Selecione o cargo para acessar as fases, o conteúdo e os simulados.</p>
          </div>
          <Link href={`/estudo/${concurso.id}/cargos/novo`} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs sm:text-sm font-bold border border-teal-200/70 transition-all self-start sm:self-auto shadow-sm">
            <span className="material-symbols-outlined text-base text-teal-700">add</span> Adicionar Novo Cargo
          </Link>
        </div>

        {cargos.length === 0 ? (
          <div className="bg-white rounded-3xl p-6 border border-dashed border-gray-300 flex flex-col items-center text-center gap-2">
            <span className="material-symbols-outlined text-3xl text-gray-400">badge</span>
            <p className="text-gray-500 text-sm">Nenhum cargo cadastrado ainda.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {cargos.map((cg) => {
              const fases = fasesPorCargo[cg.id] || [];
              const proxima = fases.filter((f) => f.situacao_usuario === 'aguardando').sort((a, b) => (a.data_fase || '9999').localeCompare(b.data_fase || '9999'))[0];
              return (
                <article key={cg.id} className="bg-white rounded-3xl p-5 sm:p-6 border border-[#f0edf2] shadow-[0_12px_36px_-8px_rgba(45,35,66,0.05),0_0_1px_1px_rgba(226,222,233,0.65)] hover:border-indigo-200 hover:shadow-md transition-all group relative">
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-100">
                    <Link href={`/estudo/${concurso.id}/cargos/${cg.id}`} className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-100/80 border border-amber-200/80 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                        {cg.imagem_url ? <img src={cg.imagem_url} alt={cg.nome_cargo} className="w-full h-full object-cover" /> : <span className="material-symbols-outlined text-2xl text-amber-700">badge</span>}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          {planosPorCargo[cg.id] ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Plano de Estudos ativo
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-stone-50 text-stone-500 border border-stone-200 text-[11px] font-bold">Sem plano de estudos</span>
                          )}
                        </div>
                        <h3 className="font-bold text-gray-900 text-base sm:text-lg group-hover:text-indigo-600 transition-colors truncate">{cg.nome_cargo}</h3>
                      </div>
                    </Link>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setMenuCargoId(menuCargoId === cg.id ? null : cg.id); }} className="w-8 h-8 rounded-lg hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-800 transition-colors shrink-0" aria-label="Mais opções">
                      <span className="material-symbols-outlined">more_vert</span>
                    </button>
                    {menuCargoId === cg.id && (
                      <div className="absolute right-6 top-16 z-20 rounded-xl bg-white shadow-xl border border-gray-100 overflow-hidden" style={{ minWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                        <Link href={`/estudo/${concurso.id}/cargos/${cg.id}/editar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-gray-50 flex items-center gap-2"><span className="material-symbols-outlined text-base">edit</span> Editar</Link>
                        <button type="button" disabled={processandoCargo === cg.id} onClick={() => handleDuplicarCargo(cg)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-gray-50 flex items-center gap-2"><span className="material-symbols-outlined text-base">content_copy</span> Duplicar</button>
                        <button type="button" disabled={processandoCargo === cg.id} onClick={() => handleExcluirCargo(cg)} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-gray-50 flex items-center gap-2 text-error"><span className="material-symbols-outlined text-base">delete</span> Excluir</button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mt-4">
                    <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-gray-50/70 border border-gray-100 hover:bg-white hover:border-gray-200 transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-xl">groups</span></div>
                      <div>
                        <span className="block text-[11px] font-semibold text-gray-500">Vagas do Concurso</span>
                        <span className="block text-xs sm:text-sm font-bold text-gray-900">{cg.vagas_gerais ?? 0} imediatas + {cg.vagas_cadastro_reserva ?? 0} CR</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-gray-50/70 border border-gray-100 hover:bg-white hover:border-gray-200 transition-colors">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0"><span className="material-symbols-outlined text-xl">payments</span></div>
                      <div>
                        <span className="block text-[11px] font-semibold text-gray-500">Remuneração Inicial</span>
                        <span className="block text-xs sm:text-sm font-bold text-gray-900">{cg.remuneracao != null ? `R$ ${cg.remuneracao.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` : '—'}</span>
                        {cg.valor_inscricao != null && <span className="block text-[11px] text-gray-500">Inscrição: {moeda(Number(cg.valor_inscricao))}</span>}
                      </div>
                    </div>
                    <Link href={`/estudo/${concurso.id}/cargos/${cg.id}`} className="flex items-center justify-between p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100/70 hover:bg-indigo-50/80 transition-colors">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 shadow-sm"><span className="material-symbols-outlined text-xl">assignment</span></div>
                        <div className="min-w-0">
                          <span className="block text-[11px] font-semibold text-gray-500">Fases Cadastradas</span>
                          <span className="block text-xs sm:text-sm font-bold text-gray-900 truncate">
                            {fases.length === 0 ? 'Nenhuma fase ainda' : `${fases.length} fase${fases.length === 1 ? '' : 's'}${proxima ? ` · próxima: ${proxima.tipo_fase.replace(/_/g, ' ')}` : ''}`}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-indigo-700 ml-2 shrink-0">Acessar Fases →</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
