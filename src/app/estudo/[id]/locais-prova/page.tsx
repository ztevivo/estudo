'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getConcursoById, getCargos, getFases, getLocaisProva, salvarLocalProva,
  getAlertasConcurso, createAlertaConcurso, updateAlertaConcurso, deleteAlertaConcurso,
} from '@/lib/supabase/estudo';
import { formatDate, diasEntreHojeE, hojeISOLocal } from '@/lib/utils/format';
import type { Concurso, Cargo, Fase, LocalProva, AlertaConcurso, TipoAlertaConcurso } from '@/types/estudo';

const TIPO_ALERTA: Record<TipoAlertaConcurso, { label: string; cls: string; icone: string }> = {
  atraso: { label: 'Atraso', cls: 'bg-amber-50 text-amber-800 border-amber-200', icone: 'schedule' },
  mudanca_local: { label: 'Mudança de local', cls: 'bg-red-50 text-red-700 border-red-200', icone: 'wrong_location' },
  retificacao: { label: 'Retificação', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', icone: 'edit_document' },
  aviso_banca: { label: 'Aviso da banca', cls: 'bg-sky-50 text-sky-700 border-sky-200', icone: 'campaign' },
  outro: { label: 'Outro', cls: 'bg-stone-50 text-stone-600 border-stone-200', icone: 'info' },
};

const inputSm = 'w-full bg-gray-50 border border-gray-200/70 rounded-lg px-2.5 py-1.5 text-xs';

/** Sugere a fase do fluxo que divulga o local: Cartão de Confirmação,
 *  "local(is) de prova" etc., antes da data da prova. */
function sugerirDivulgacao(prova: Fase, fases: Fase[]): Fase | null {
  const candidatas = fases.filter((f) => f.id !== prova.id && f.categoria !== 'prova' && /cart[aã]o de confirma|locais? de prova|local de realiza/i.test(f.tipo_fase));
  const antes = candidatas.filter((f) => !prova.data_fase || !f.data_fase || f.data_fase <= prova.data_fase);
  return antes.sort((a, b) => (b.data_fase || '').localeCompare(a.data_fase || ''))[0] || null;
}

/** Locais de Prova & Alertas — pedido de o dono em 24/set/2026 (antes
 *  era um botão "Prévia" na página do concurso). */
export default function LocaisProvaPage({ params }: { params: { id: string } }) {
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [fasesPorCargo, setFasesPorCargo] = useState<Record<string, Fase[]>>({});
  const [locais, setLocais] = useState<Record<string, LocalProva>>({});
  const [alertas, setAlertas] = useState<AlertaConcurso[]>([]);
  const [editando, setEditando] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const carregar = useCallback(async () => {
    const [c, cg, al] = await Promise.all([getConcursoById(params.id), getCargos(params.id), getAlertasConcurso(params.id)]);
    setConcurso(c);
    setCargos(cg);
    setAlertas(al);
    const listas = await Promise.all(cg.map((x) => getFases(x.id)));
    const mapa = Object.fromEntries(cg.map((x, i) => [x.id, listas[i]]));
    setFasesPorCargo(mapa);
    setLocais(await getLocaisProva(listas.flat().filter((f) => f.categoria === 'prova').map((f) => f.id)));
    setLoading(false);
  }, [params.id]);

  useEffect(() => { carregar(); }, [carregar]);

  if (loading) return <div className="pt-6 max-w-5xl mx-auto"><div className="animate-pulse h-64 bg-surface-container-high rounded-3xl" /></div>;
  if (!concurso) return <p className="text-center py-12 text-outline">Concurso não encontrado</p>;

  const hoje = hojeISOLocal();
  const provas = cargos.flatMap((cg) => (fasesPorCargo[cg.id] || []).filter((f) => f.categoria === 'prova').map((f) => ({ cargo: cg, fase: f })));
  const alertasAbertos = alertas.filter((a) => !a.resolvido);

  return (
    <div className="pt-6 pb-10 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link href={`/estudo/${params.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 hover:text-indigo-600 group">
          <span className="material-symbols-outlined text-base text-gray-500 group-hover:-translate-x-0.5 transition-transform">arrow_back</span> Voltar ao Concurso
        </Link>
      </div>

      <header>
        <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
          <span className="material-symbols-outlined text-indigo-500">location_on</span> Locais de Prova &amp; Alertas
        </h1>
        <p className="text-sm text-gray-500 mt-1">{concurso.nome}</p>
      </header>

      {/* Locais de prova */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">Locais de prova</h2>
        {provas.length === 0 && <p className="text-sm text-gray-500 bg-white rounded-2xl p-5 border border-dashed border-gray-300">Nenhuma fase de prova cadastrada nos cargos deste concurso.</p>}
        {provas.map(({ cargo, fase }) => {
          const local = locais[fase.id];
          const fases = fasesPorCargo[cargo.id] || [];
          const divulgacao = (local?.fase_divulgacao_id ? fases.find((f) => f.id === local.fase_divulgacao_id) : null) || sugerirDivulgacao(fase, fases);
          const temLocal = !!(local?.local_nome || local?.endereco);
          const dias = fase.data_fase ? diasEntreHojeE(fase.data_fase) : NaN;
          const aindaNaoSaiu = !temLocal && divulgacao?.data_fase && divulgacao.data_fase > hoje;
          return (
            <article key={fase.id} className="bg-white rounded-3xl p-5 border border-[#f0edf2] shadow-[0_12px_36px_-8px_rgba(45,35,66,0.05),0_0_1px_1px_rgba(226,222,233,0.65)] space-y-3">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-gray-500">{cargo.nome_cargo}</p>
                  <h3 className="font-bold text-gray-900 leading-snug">{fase.tipo_fase}</h3>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs">
                    {fase.data_fase && <span className="px-2.5 py-0.5 rounded-full bg-stone-50 border border-stone-200 font-semibold text-slate-600">{formatDate(fase.data_fase)}</span>}
                    {Number.isFinite(dias) && dias >= 0 && <span className="text-indigo-600 font-bold">{dias === 0 ? 'É hoje' : `Faltam ${dias} dias`}</span>}
                  </div>
                </div>
                {editando !== fase.id && (
                  <button type="button" onClick={() => setEditando(fase.id)} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100">
                    <span className="material-symbols-outlined text-sm">{temLocal ? 'edit' : 'add'}</span> {temLocal ? 'Editar' : 'Cadastrar local'}
                  </button>
                )}
              </div>

              {editando === fase.id ? (
                <FormLocal fase={fase} fases={fases} local={local} sugestao={divulgacao} onCancelar={() => setEditando(null)} onSalvo={async () => { setEditando(null); await carregar(); }} />
              ) : temLocal ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-2xl bg-gray-50/70 border border-gray-100">
                    <p className="font-bold text-gray-900">{local!.local_nome || 'Local'}</p>
                    {local!.endereco && <p className="text-gray-600 text-xs mt-0.5">{local!.endereco}{local!.cidade ? ` — ${local!.cidade}` : ''}</p>}
                    {local!.sala && <p className="text-gray-600 text-xs">Sala: {local!.sala}</p>}
                    {local!.link_mapa && <a href={local!.link_mapa} target="_blank" rel="noreferrer" className="text-xs text-indigo-600 font-semibold hover:underline inline-flex items-center gap-0.5 mt-1"><span className="material-symbols-outlined text-sm">map</span> Abrir no mapa</a>}
                  </div>
                  <div className="p-3 rounded-2xl bg-gray-50/70 border border-gray-100 text-xs text-gray-700 space-y-0.5">
                    {local!.abertura_portoes && <p>Portões abrem: <strong>{local!.abertura_portoes}</strong></p>}
                    {local!.fechamento_portoes && <p>Portões fecham: <strong className="text-red-700">{local!.fechamento_portoes}</strong></p>}
                    {local!.inicio_prova && <p>Início da prova: <strong>{local!.inicio_prova}</strong></p>}
                    {local!.duracao_minutos && <p>Duração: <strong>{Math.floor(local!.duracao_minutos / 60)}h{local!.duracao_minutos % 60 ? String(local!.duracao_minutos % 60).padStart(2, '0') : ''}</strong></p>}
                    {!local!.abertura_portoes && !local!.inicio_prova && <p className="text-gray-400">Horários ainda não cadastrados.</p>}
                  </div>
                </div>
              ) : (
                <p className={`text-xs px-3 py-2 rounded-xl ${aindaNaoSaiu ? 'bg-amber-50 text-amber-800' : 'bg-indigo-50/60 text-indigo-800'}`}>
                  {aindaNaoSaiu
                    ? <>O local sai em <strong>{formatDate(divulgacao!.data_fase!)}</strong> ({divulgacao!.tipo_fase}).</>
                    : divulgacao?.data_fase
                      ? <>A divulgação estava prevista para {formatDate(divulgacao.data_fase)} ({divulgacao.tipo_fase}) — confira e cadastre o local.</>
                      : <>Ainda não há data de divulgação do local no fluxo. Cadastre quando sair.</>}
                </p>
              )}

              {!editando && local?.regras_dia && (
                <details className="text-xs">
                  <summary className="cursor-pointer font-bold text-gray-700">Regras do dia da prova</summary>
                  <p className="mt-1.5 whitespace-pre-wrap text-gray-600 bg-gray-50/70 rounded-xl p-3">{local.regras_dia}</p>
                </details>
              )}
            </article>
          );
        })}
      </section>

      {/* Alertas */}
      <SecaoAlertas concursoId={params.id} alertas={alertas} fases={provas.map((p) => p.fase)} abertos={alertasAbertos.length} onMudou={carregar} />
    </div>
  );
}

function FormLocal({ fase, fases, local, sugestao, onCancelar, onSalvo }: { fase: Fase; fases: Fase[]; local?: LocalProva; sugestao: Fase | null; onCancelar: () => void; onSalvo: () => void }) {
  const [divulgacaoId, setDivulgacaoId] = useState(local?.fase_divulgacao_id || sugestao?.id || '');
  const [nome, setNome] = useState(local?.local_nome || '');
  const [endereco, setEndereco] = useState(local?.endereco || '');
  const [cidade, setCidade] = useState(local?.cidade || '');
  const [sala, setSala] = useState(local?.sala || '');
  const [mapa, setMapa] = useState(local?.link_mapa || '');
  const [abertura, setAbertura] = useState(local?.abertura_portoes || '');
  const [fechamento, setFechamento] = useState(local?.fechamento_portoes || '');
  const [inicio, setInicio] = useState(local?.inicio_prova || '');
  const [duracao, setDuracao] = useState(local?.duracao_minutos != null ? String(local.duracao_minutos) : '');
  const [regras, setRegras] = useState(local?.regras_dia || '');
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      await salvarLocalProva(fase.id, {
        fase_divulgacao_id: divulgacaoId || null,
        local_nome: nome.trim() || null, endereco: endereco.trim() || null, cidade: cidade.trim() || null, sala: sala.trim() || null,
        link_mapa: mapa.trim() || null, abertura_portoes: abertura || null, fechamento_portoes: fechamento || null, inicio_prova: inicio || null,
        duracao_minutos: duracao ? parseInt(duracao, 10) : null, regras_dia: regras.trim() || null,
      });
      onSalvo();
    } catch (err) {
      console.error('Erro salvando local de prova:', err);
      alert('Não deu pra salvar agora.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="bg-gray-50/60 rounded-2xl p-3 space-y-2 border border-gray-100">
      <label className="block text-[11px] font-semibold text-gray-500">Quando o local é divulgado (fase do fluxo)
        <select value={divulgacaoId} onChange={(e) => setDivulgacaoId(e.target.value)} className={`${inputSm} mt-1`}>
          <option value="">Sem data no fluxo</option>
          {fases.filter((f) => f.id !== fase.id).map((f) => <option key={f.id} value={f.id}>{f.data_fase ? `${formatDate(f.data_fase)} — ` : ''}{f.tipo_fase}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Local (ex.: Escola Estadual X)" className={inputSm} />
        <input value={sala} onChange={(e) => setSala(e.target.value)} placeholder="Bloco / sala" className={inputSm} />
        <input value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Endereço" className={inputSm} />
        <input value={cidade} onChange={(e) => setCidade(e.target.value)} placeholder="Cidade" className={inputSm} />
      </div>
      <input value={mapa} onChange={(e) => setMapa(e.target.value)} placeholder="Link do mapa (opcional)" className={inputSm} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <label className="text-[11px] text-gray-500">Portões abrem<input type="time" value={abertura} onChange={(e) => setAbertura(e.target.value)} className={inputSm} /></label>
        <label className="text-[11px] text-gray-500">Portões fecham<input type="time" value={fechamento} onChange={(e) => setFechamento(e.target.value)} className={inputSm} /></label>
        <label className="text-[11px] text-gray-500">Início<input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} className={inputSm} /></label>
        <label className="text-[11px] text-gray-500">Duração (min)<input value={duracao} onChange={(e) => setDuracao(e.target.value.replace(/[^0-9]/g, ''))} placeholder="330" className={inputSm} /></label>
      </div>
      <textarea value={regras} onChange={(e) => setRegras(e.target.value)} rows={4} placeholder="Regras do dia: documento com foto, caneta preta de corpo transparente, itens proibidos, horário mínimo para sair..." className={`${inputSm} resize-y`} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="px-3 py-1 rounded-full text-xs font-bold text-gray-600 hover:bg-gray-100">Cancelar</button>
        <button type="button" onClick={salvar} disabled={salvando} className="px-3 py-1 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </div>
  );
}

function SecaoAlertas({ concursoId, alertas, fases, abertos, onMudou }: { concursoId: string; alertas: AlertaConcurso[]; fases: Fase[]; abertos: number; onMudou: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState<TipoAlertaConcurso>('aviso_banca');
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [data, setData] = useState(hojeISOLocal());
  const [faseId, setFaseId] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function adicionar() {
    if (!titulo.trim()) return;
    setSalvando(true);
    try {
      await createAlertaConcurso({ concurso_id: concursoId, tipo, titulo: titulo.trim(), texto: texto.trim() || null, data_alerta: data, fase_id: faseId || null });
      setTitulo(''); setTexto(''); setAberto(false);
      onMudou();
    } catch (err) {
      console.error('Erro criando alerta:', err);
      alert('Não deu pra salvar agora.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">Alertas {abertos > 0 && <span className="ml-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] normal-case">{abertos} em aberto</span>}</h2>
        {!aberto && (
          <button type="button" onClick={() => setAberto(true)} className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">
            <span className="material-symbols-outlined text-sm">add</span> Adicionar
          </button>
        )}
      </div>
      {aberto && (
        <div className="bg-white rounded-2xl p-3 space-y-2 border border-gray-100">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoAlertaConcurso)} className={inputSm}>
              {(Object.keys(TIPO_ALERTA) as TipoAlertaConcurso[]).map((t) => <option key={t} value={t}>{TIPO_ALERTA[t].label}</option>)}
            </select>
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={inputSm} />
            <select value={faseId} onChange={(e) => setFaseId(e.target.value)} className={`${inputSm} col-span-2 sm:col-span-1`}>
              <option value="">Concurso inteiro</option>
              {fases.map((f) => <option key={f.id} value={f.id}>{f.tipo_fase}</option>)}
            </select>
          </div>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Portões vão abrir 30 min mais tarde" className={inputSm} autoFocus />
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder="Detalhes (opcional)" className={`${inputSm} resize-none`} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAberto(false)} className="px-3 py-1 rounded-full text-xs font-bold text-gray-600 hover:bg-gray-100">Cancelar</button>
            <button type="button" onClick={adicionar} disabled={salvando || !titulo.trim()} className="px-3 py-1 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-50">{salvando ? 'Salvando...' : 'Adicionar'}</button>
          </div>
        </div>
      )}
      {alertas.length === 0 ? (
        <p className="text-xs text-gray-500">Nenhum alerta. Registre aqui atrasos, mudança de local e avisos da banca.</p>
      ) : (
        <ul className="bg-white rounded-2xl border border-gray-100 divide-y divide-gray-100">
          {alertas.map((a) => (
            <li key={a.id} className={`p-3 flex items-start gap-3 ${a.resolvido ? 'opacity-50' : ''}`}>
              <span className={`material-symbols-outlined text-base mt-0.5 ${a.resolvido ? 'text-gray-400' : 'text-gray-600'}`}>{TIPO_ALERTA[a.tipo].icone}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${TIPO_ALERTA[a.tipo].cls}`}>{TIPO_ALERTA[a.tipo].label}</span>
                  <span className="text-[11px] text-gray-400">{formatDate(a.data_alerta)}</span>
                </div>
                <p className={`text-sm font-semibold text-gray-900 mt-0.5 ${a.resolvido ? 'line-through' : ''}`}>{a.titulo}</p>
                {a.texto && <p className="text-xs text-gray-600">{a.texto}</p>}
              </div>
              <div className="flex items-center shrink-0">
                <button type="button" title={a.resolvido ? 'Reabrir' : 'Marcar como resolvido'} onClick={async () => { await updateAlertaConcurso(a.id, { resolvido: !a.resolvido }); onMudou(); }} className="w-7 h-7 rounded-full text-gray-400 hover:text-emerald-600 hover:bg-gray-50 flex items-center justify-center"><span className="material-symbols-outlined text-base">{a.resolvido ? 'undo' : 'check'}</span></button>
                <button type="button" title="Excluir" onClick={async () => { if (confirm('Excluir este alerta?')) { await deleteAlertaConcurso(a.id); onMudou(); } }} className="w-7 h-7 rounded-full text-gray-400 hover:text-red-600 hover:bg-gray-50 flex items-center justify-center"><span className="material-symbols-outlined text-base">delete</span></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
