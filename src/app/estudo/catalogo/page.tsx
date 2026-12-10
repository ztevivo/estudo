'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { formatDate, hojeISOLocal } from '@/lib/utils/format';
import { listarCatalogo, importarDoCatalogo } from '@/lib/supabase/estudo-catalogo';
import { normalizarTexto } from '@/lib/estudo/parseMarkdownRegrasProva';
import { ESCOLARIDADE_LABEL } from '@/types/estudo';
import type { CatalogoConcurso, CatalogoCargo, EscolaridadeCargo } from '@/types/estudo';

/** Catálogo de concursos (02/out/2026, pedido do dono): concursos já
 *  cadastrados e revisados por nós. O usuário escolhe o cargo e recebe a
 *  cópia completa (etapas, conteúdo, regras, questões...) — só o plano de
 *  estudos ele gera depois, com base no tempo dele. */

const campo = 'bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 focus:border-secondary focus:outline-none text-sm';

const moeda = (v: number) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function inscricoesAbertas(c: CatalogoConcurso, hoje: string): boolean {
  if (!c.data_inscricao_inicio && !c.data_inscricao_fim) return false;
  if (c.data_inscricao_inicio && hoje < c.data_inscricao_inicio) return false;
  if (c.data_inscricao_fim && hoje > c.data_inscricao_fim) return false;
  return true;
}

function situacaoInscricao(c: CatalogoConcurso, hoje: string): { texto: string; cls: string } | null {
  const ini = c.data_inscricao_inicio;
  const fim = c.data_inscricao_fim;
  if (!ini && !fim) return null;
  if (fim && hoje > fim) return { texto: 'Inscrições encerradas', cls: 'bg-surface-container text-on-surface-variant' };
  if (ini && hoje < ini) return { texto: 'Inscrições em breve', cls: 'bg-amber-100 text-amber-800' };
  return { texto: 'Inscrições abertas', cls: 'bg-emerald-100 text-emerald-800' };
}

function SeloPronto({ icon, texto }: { icon: string; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-container/70 text-on-secondary-container text-[11px] font-bold">
      <span className="material-symbols-outlined text-[13px]">{icon}</span> {texto}
    </span>
  );
}

function selosDoCargo(cg: CatalogoCargo) {
  const selos: { icon: string; texto: string }[] = [];
  const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
  if (cg.etapas > 0) selos.push({ icon: 'event_note', texto: n(cg.etapas, 'etapa', 'etapas') });
  if (cg.disciplinas > 0 || cg.topicos > 0) {
    selos.push({ icon: 'menu_book', texto: `${n(cg.disciplinas, 'disciplina', 'disciplinas')} / ${n(cg.topicos, 'tópico', 'tópicos')}` });
  }
  if (cg.regras > 0) selos.push({ icon: 'gavel', texto: 'Regras de aprovação' });
  if (cg.questoes > 0) selos.push({ icon: 'quiz', texto: n(cg.questoes, 'questão', 'questões') });
  if (cg.tem_discursiva) selos.push({ icon: 'edit_note', texto: 'Redação/discursiva' });
  if (cg.tem_taf) selos.push({ icon: 'directions_run', texto: 'TAF' });
  return selos;
}

export default function CatalogoConcursosPage() {
  const router = useRouter();
  const [catalogo, setCatalogo] = useState<CatalogoConcurso[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [escolaridade, setEscolaridade] = useState<EscolaridadeCargo | ''>('');
  const [soAbertas, setSoAbertas] = useState(false);
  const [importando, setImportando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      setCatalogo(await listarCatalogo());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu pra carregar o catálogo agora.');
      setCatalogo([]);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const hoje = hojeISOLocal();

  const escolaridadesUsadas = useMemo(() => {
    const set = new Set<EscolaridadeCargo>();
    (catalogo || []).forEach((c) => c.cargos.forEach((cg) => { if (cg.escolaridade) set.add(cg.escolaridade); }));
    return (Object.keys(ESCOLARIDADE_LABEL) as EscolaridadeCargo[]).filter((e) => set.has(e));
  }, [catalogo]);

  // Busca: se o texto bate no concurso (nome/órgão/banca), mostra todos os
  // cargos dele; se bate só no nome de alguns cargos, mostra só esses.
  const filtrados = useMemo(() => {
    const termo = normalizarTexto(busca.trim());
    return (catalogo || [])
      .filter((c) => !soAbertas || inscricoesAbertas(c, hoje))
      .map((c) => {
        const bateConcurso = !termo || [c.nome, c.orgao, c.banca].some((t) => t && normalizarTexto(t).includes(termo));
        const cargos = c.cargos.filter((cg) =>
          (!escolaridade || cg.escolaridade === escolaridade) &&
          (bateConcurso || normalizarTexto(cg.nome_cargo).includes(termo))
        );
        return { ...c, cargos };
      })
      .filter((c) => c.cargos.length > 0);
  }, [catalogo, busca, escolaridade, soAbertas, hoje]);

  async function adicionar(c: CatalogoConcurso, cargos: CatalogoCargo[]) {
    const nomes = cargos.map((cg) => `• ${cg.nome_cargo}`).join('\n');
    const jaTem = c.meu_concurso_id ? '\n\nVocê já tem este concurso — os cargos serão acrescentados a ele.' : '';
    if (!window.confirm(
      `Adicionar aos seus concursos?\n\n${c.nome}\n${nomes}\n\nVêm prontos: etapas, conteúdo programático, regras e o que mais estiver cadastrado. O plano de estudos você gera depois, com base no seu tempo.${jaTem}`
    )) return;
    setImportando(cargos.length === 1 ? cargos[0].id : c.id);
    try {
      const meuId = await importarDoCatalogo(c.id, cargos.map((cg) => cg.id));
      router.push(`/estudo/${meuId}`);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Não deu pra adicionar agora. Tente de novo em instantes.');
      setImportando(null);
    }
  }

  if (catalogo === null) {
    return <div className="pt-6 pb-8"><div className="rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 300 }} /></div>;
  }

  return (
    <div className="pt-6 pb-16 space-y-6">
      <div>
        <CabecalhoSecao icon="library_books" rotulo="ESTUDO" titulo="Catálogo de concursos" colorKey="secondary-light" />
        <p className="text-on-surface-variant text-sm mt-1 max-w-2xl">
          Concursos já cadastrados e revisados por nós, com etapas, conteúdo programático e regras de aprovação. Escolha o seu cargo e ele
          entra pronto na sua lista — sem precisar digitar o edital.
        </p>
      </div>

      {/* Filtros */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/30 estudo-shadow grid grid-cols-1 sm:grid-cols-[1fr_220px_auto] gap-3 items-end">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-outline font-bold">Buscar</span>
          <div className="relative">
            <span className="material-symbols-outlined text-lg text-outline absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">search</span>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Concurso, órgão, banca ou cargo" className={`${campo} w-full pl-9`} />
          </div>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-outline font-bold">Escolaridade</span>
          <select value={escolaridade} onChange={(e) => setEscolaridade(e.target.value as EscolaridadeCargo | '')} className={campo}>
            <option value="">Todas</option>
            {escolaridadesUsadas.map((e) => <option key={e} value={e}>{ESCOLARIDADE_LABEL[e]}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-on-surface cursor-pointer select-none py-2">
          <input type="checkbox" checked={soAbertas} onChange={(e) => setSoAbertas(e.target.checked)} className="w-4 h-4 accent-secondary" />
          Inscrições abertas
        </label>
      </section>

      {erro ? (
        <div className="bg-error-container/40 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm text-on-surface">{erro}</p>
          <button type="button" onClick={carregar} className="text-primary text-sm font-bold">Tentar de novo</button>
        </div>
      ) : catalogo.length === 0 ? (
        <div className="bg-surface-container-low rounded-2xl p-8 border border-dashed border-outline-variant/50 text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-outline">auto_stories</span>
          <h3 className="font-headline font-bold text-lg text-on-surface">O catálogo ainda está sendo montado</h3>
          <p className="text-sm text-on-surface-variant max-w-md mx-auto">
            Logo os principais concursos aparecem aqui, prontos para adicionar. Enquanto isso, você pode cadastrar o seu à mão.
          </p>
          <Link href="/estudo/novo" className="inline-block text-primary text-sm font-bold">Cadastrar concurso manualmente</Link>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="text-center py-10 space-y-2">
          <span className="material-symbols-outlined text-3xl text-outline">search_off</span>
          <p className="text-sm text-on-surface-variant">Nenhum concurso com esses filtros.</p>
          <p className="text-xs text-on-surface-variant">
            Não achou o seu? <Link href="/estudo/novo" className="text-primary font-bold">Cadastre à mão</Link>.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtrados.map((c) => {
            const situacao = situacaoInscricao(c, hoje);
            const faltam = c.cargos.filter((cg) => !cg.importado);
            return (
              <article key={c.id} className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 estudo-shadow overflow-hidden">
                {/* Concurso */}
                <div className="p-5 flex flex-col sm:flex-row gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200/70 flex items-center justify-center shrink-0 overflow-hidden">
                    {c.imagem_url
                      ? <img src={c.imagem_url} alt={c.nome} className="w-full h-full object-cover" />
                      : <span className="material-symbols-outlined text-3xl text-amber-700">account_balance</span>}
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      {c.orgao && <p className="text-[11px] font-extrabold tracking-wider text-amber-900 uppercase">{c.orgao}</p>}
                      <h2 className="font-headline font-bold text-lg text-on-surface leading-snug">{c.nome}</h2>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.banca && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-semibold">
                          <span className="material-symbols-outlined text-[14px]">apartment</span> {c.banca}
                        </span>
                      )}
                      {situacao && <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${situacao.cls}`}>{situacao.texto}</span>}
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-on-surface-variant">
                      {(c.data_inscricao_inicio || c.data_inscricao_fim) && (
                        <span className="inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[15px]">how_to_reg</span>
                          Inscrições: {c.data_inscricao_inicio ? formatDate(c.data_inscricao_inicio) : '—'} a {c.data_inscricao_fim ? formatDate(c.data_inscricao_fim) : '—'}
                        </span>
                      )}
                      {c.valor_inscricao != null && (
                        <span className="inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[15px]">payments</span> Taxa: {moeda(c.valor_inscricao)}
                        </span>
                      )}
                      {c.link_oficial && (
                        <a href={c.link_oficial} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary font-bold hover:underline">
                          <span className="material-symbols-outlined text-[15px]">open_in_new</span> Link oficial
                        </a>
                      )}
                      {c.atualizado_em && (
                        <span className="inline-flex items-center gap-1">
                          <span className="material-symbols-outlined text-[15px]">update</span> Atualizado em {formatDate(c.atualizado_em)}
                        </span>
                      )}
                    </div>
                  </div>
                  {c.meu_concurso_id && (
                    <Link href={`/estudo/${c.meu_concurso_id}`} className="self-start shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold hover:bg-emerald-100">
                      <span className="material-symbols-outlined text-sm">check_circle</span> Nos seus concursos
                    </Link>
                  )}
                </div>

                {/* Cargos */}
                <div className="border-t border-outline-variant/30 divide-y divide-outline-variant/20">
                  {c.cargos.map((cg) => {
                    const selos = selosDoCargo(cg);
                    return (
                      <div key={cg.id} className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center shrink-0 overflow-hidden">
                            {cg.imagem_url
                              ? <img src={cg.imagem_url} alt={cg.nome_cargo} className="w-full h-full object-cover" />
                              : <span className="material-symbols-outlined text-xl text-on-surface-variant">badge</span>}
                          </div>
                          <div className="min-w-0 space-y-1.5">
                            <h3 className="font-bold text-sm text-on-surface">{cg.nome_cargo}</h3>
                            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-on-surface-variant">
                              {cg.escolaridade && <span>{ESCOLARIDADE_LABEL[cg.escolaridade]}</span>}
                              {cg.remuneracao != null && <span className="font-semibold text-on-surface">{moeda(cg.remuneracao)}</span>}
                              {(cg.vagas_gerais != null || cg.vagas_cadastro_reserva != null) && (
                                <span>{cg.vagas_gerais ?? 0} vaga{(cg.vagas_gerais ?? 0) === 1 ? '' : 's'}{cg.vagas_cadastro_reserva ? ` + ${cg.vagas_cadastro_reserva} CR` : ''}</span>
                              )}
                              {cg.data_prova && (
                                <span className="inline-flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[14px]">event</span> {cg.data_prova < hoje ? 'Prova aplicada em' : 'Prova em'} {formatDate(cg.data_prova)}
                                </span>
                              )}
                              {/* 02/out/2026: concurso que já passou também pode ser importado — serve de treino para quando abrir de novo. */}
                              {cg.data_prova && cg.data_prova < hoje && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-secondary-container text-on-secondary-container px-2 py-0.5 font-semibold">
                                  <span className="material-symbols-outlined text-[14px]">history_edu</span> Concurso anterior — bom para treinar para o próximo
                                </span>
                              )}
                            </div>
                            {selos.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {selos.map((s) => <SeloPronto key={s.texto} icon={s.icon} texto={s.texto} />)}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 md:pl-3">
                          {cg.importado ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                                <span className="material-symbols-outlined text-sm">check</span> Já está nos seus concursos
                              </span>
                              {c.meu_concurso_id && (
                                <Link href={`/estudo/${c.meu_concurso_id}`} className="px-3 py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold">Abrir</Link>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={importando !== null}
                              onClick={() => adicionar(c, [cg])}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold hover:opacity-90 disabled:opacity-50 transition-opacity"
                            >
                              <span className="material-symbols-outlined text-base">{importando === cg.id ? 'hourglass_top' : 'add'}</span>
                              {importando === cg.id ? 'Adicionando...' : 'Adicionar aos meus concursos'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {faltam.length > 1 && (
                  <div className="px-5 py-3 bg-surface-container-low/60 border-t border-outline-variant/30 flex justify-end">
                    <button
                      type="button"
                      disabled={importando !== null}
                      onClick={() => adicionar(c, faltam)}
                      className="text-xs font-bold text-primary hover:underline disabled:opacity-50"
                    >
                      {importando === c.id ? 'Adicionando...' : `Adicionar os ${faltam.length} cargos`}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="bg-amber-100/50 rounded-2xl p-4 flex items-start gap-3 border border-dashed border-amber-200">
        <span className="material-symbols-outlined text-amber-700">lightbulb</span>
        <p className="text-sm text-amber-900 m-0">
          Ao adicionar, você recebe tudo que vem do edital: etapas, datas, conteúdo programático, regras de aprovação e questões das provas.
          O plano de estudos você gera depois, com base no seu tempo. Concursos que já passaram também ficam aqui: dá para importar e treinar com o edital anterior enquanto o próximo não sai.
        </p>
      </div>
    </div>
  );
}
