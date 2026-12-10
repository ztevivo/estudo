'use client';

import { useEffect, useMemo, useState } from 'react';
import { iniciarSessao, atualizarSessao, registrarSessaoManual, descartarSessao, getQuestoesResolvidas } from '@/lib/supabase/estudo';
import { segundosDecorridos, formatarCronometro, formatarMinutos } from '@/lib/estudo/planoEstudos';
import { TIPO_MATERIAL } from '@/components/estudo/AcervoMateriais';
import type { PlanoEstudo, PlanoMateria, SessaoEstudo, TipoSessao, ConteudoItem, MaterialEstudo } from '@/types/estudo';

const TIPOS: { valor: TipoSessao; label: string }[] = [
  { valor: 'teoria', label: 'Teoria' },
  { valor: 'questoes', label: 'Questões' },
  { valor: 'revisao', label: 'Revisão' },
  { valor: 'lei_seca', label: 'Lei seca' },
  { valor: 'discursiva', label: 'Discursiva' },
];

type Props = {
  plano: PlanoEstudo;
  materias: PlanoMateria[];
  conteudo: ConteudoItem[];
  materiais: MaterialEstudo[];
  sessaoAtiva: SessaoEstudo | null;
  materiaInicialId: string | null;
  topicoInicialId?: string | null;
  tipoInicial?: TipoSessao;
  topicoMateria: Map<string, string>;
  onFechar: () => void;
  onMudou: (concluida?: SessaoEstudo) => void;
};

/** Registrar Sessão — tela 3 do Stitch, 25/set/2026. Cronômetro que
 *  inicia, pausa e finaliza (fica salvo no banco: fechar a aba ou trocar
 *  de aparelho não perde a contagem) ou tempo manual. Questões: as do
 *  Banco de Questões durante a sessão entram sozinhas; as feitas fora do
 *  sistema (outro site, livro) são informadas à mão. */
export function SessaoEstudoModal({ plano, materias, conteudo, materiais, sessaoAtiva, materiaInicialId, topicoInicialId, tipoInicial, topicoMateria, onFechar, onMudou }: Props) {
  const [modo, setModo] = useState<'cronometro' | 'manual'>('cronometro');
  const [materiaId, setMateriaId] = useState<string>(sessaoAtiva?.materia_id || materiaInicialId || materias[0]?.id || '');
  const [tipo, setTipo] = useState<TipoSessao>(sessaoAtiva?.tipo || tipoInicial || 'teoria');
  const [topicoId, setTopicoId] = useState<string>(sessaoAtiva?.topico_id || topicoInicialId || materias.find((m) => m.id === (sessaoAtiva?.materia_id || materiaInicialId))?.topico_atual_id || '');
  const [agora, setAgora] = useState(Date.now());
  const [sessao, setSessao] = useState<SessaoEstudo | null>(sessaoAtiva);
  const [minutosManual, setMinutosManual] = useState('');
  const [dataManual, setDataManual] = useState(() => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); });
  const [questoesFora, setQuestoesFora] = useState('');
  const [acertosFora, setAcertosFora] = useState('');
  const [fonteQuestoes, setFonteQuestoes] = useState('');
  const [materialIds, setMaterialIds] = useState<string[]>(sessaoAtiva?.material_ids || []);
  const [materialTexto, setMaterialTexto] = useState(sessaoAtiva?.material_texto || '');
  const [ondeParei, setOndeParei] = useState(materias.find((m) => m.id === materiaId)?.onde_parei || '');
  const [banco, setBanco] = useState<{ total: number; acertos: number } | null>(null);
  const [salvando, setSalvando] = useState(false);

  const materia = materias.find((m) => m.id === materiaId);
  const topicos = useMemo(() => (materia?.conteudo_id ? conteudo.filter((c) => topicoMateria.get(c.id) === materia.id && c.id !== materia.conteudo_id) : []), [conteudo, materia, topicoMateria]);
  const materiaisDaMateria = materiais.filter((m) => m.conteudo_id && materia?.conteudo_id && topicoMateria.get(m.conteudo_id) === materia.id);
  const outrosMateriais = materiais.filter((m) => !materiaisDaMateria.includes(m));

  useEffect(() => {
    if (!sessao || sessao.pausado_em) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sessao]);

  // Questões do Banco feitas durante a sessão (ou no dia, no modo manual)
  useEffect(() => {
    (async () => {
      const desde = sessao ? sessao.inicio : new Date(dataManual).toISOString();
      const lista = await getQuestoesResolvidas(desde, new Date(Date.now() + 60000).toISOString());
      const daMateria = lista.filter((q) => topicoMateria.get(q.topico_id) === materiaId);
      setBanco({ total: daMateria.reduce((a, q) => a + q.total, 0), acertos: daMateria.reduce((a, q) => a + q.acertos, 0) });
    })();
  }, [sessao, materiaId, dataManual, topicoMateria]);

  const segundos = sessao ? segundosDecorridos(sessao, agora) : 0;
  const qFora = parseInt(questoesFora, 10) || 0;
  const aFora = Math.min(parseInt(acertosFora, 10) || 0, qFora);
  const totalQ = (banco?.total || 0) + qFora;
  const totalA = (banco?.acertos || 0) + aFora;

  async function iniciar() {
    setSalvando(true);
    try {
      const indice = materias.findIndex((m) => m.id === materiaId);
      const id = await iniciarSessao({ plano_id: plano.id, materia_id: materiaId || null, topico_id: topicoId || null, tipo, volta: plano.volta_atual, bloco_indice: indice >= 0 ? indice : null });
      const nova: SessaoEstudo = { id, plano_id: plano.id, materia_id: materiaId || null, topico_id: topicoId || null, tipo, status: 'em_andamento', inicio: new Date().toISOString(), pausado_em: null, segundos_pausados: 0, fim: null, minutos: null, questoes: null, acertos: null, questoes_automaticas: false, questoes_banco: null, acertos_banco: null, questoes_fora: null, acertos_fora: null, fonte_questoes: null, material_ids: materialIds, material_texto: materialTexto || null, onde_parei: null, volta: plano.volta_atual, bloco_indice: indice, created_at: new Date().toISOString() };
      setSessao(nova);
      onMudou();
    } catch (err) {
      console.error('Erro iniciando sessão:', err);
      alert('Não deu pra iniciar agora.');
    } finally {
      setSalvando(false);
    }
  }

  async function pausarOuRetomar() {
    if (!sessao) return;
    const agoraISO = new Date().toISOString();
    const mudanca = sessao.pausado_em
      ? { pausado_em: null, segundos_pausados: sessao.segundos_pausados + Math.floor((Date.now() - new Date(sessao.pausado_em).getTime()) / 1000) }
      : { pausado_em: agoraISO };
    await atualizarSessao(sessao.id, mudanca);
    setSessao({ ...sessao, ...mudanca });
    setAgora(Date.now());
    onMudou();
  }

  async function ajustar(deltaMin: number) {
    if (!sessao) return;
    const novo = sessao.segundos_pausados - deltaMin * 60;
    if (segundosDecorridos({ ...sessao, segundos_pausados: novo }, agora) < 0) return;
    await atualizarSessao(sessao.id, { segundos_pausados: novo });
    setSessao({ ...sessao, segundos_pausados: novo });
  }

  async function finalizar() {
    setSalvando(true);
    try {
      const comum = {
        materia_id: materiaId || null, topico_id: topicoId || null, tipo,
        questoes: totalQ, acertos: totalA, questoes_automaticas: (banco?.total || 0) > 0,
        questoes_banco: banco?.total || 0, acertos_banco: banco?.acertos || 0,
        questoes_fora: qFora || null, acertos_fora: qFora ? aFora : null, fonte_questoes: fonteQuestoes.trim() || null,
        material_ids: materialIds.length ? materialIds : null, material_texto: materialTexto.trim() || null, onde_parei: ondeParei.trim() || null,
      };
      let concluida: SessaoEstudo;
      if (modo === 'cronometro' && sessao) {
        const fim = new Date().toISOString();
        const base = sessao.pausado_em ? { ...sessao, segundos_pausados: sessao.segundos_pausados + Math.floor((Date.now() - new Date(sessao.pausado_em).getTime()) / 1000), pausado_em: null } : sessao;
        const minutos = Math.max(1, Math.round(segundosDecorridos({ ...base, fim }) / 60));
        const dados = { ...comum, status: 'concluida' as const, fim, minutos, pausado_em: null, segundos_pausados: base.segundos_pausados };
        await atualizarSessao(sessao.id, dados);
        concluida = { ...sessao, ...dados };
      } else {
        const minutos = parseInt(minutosManual, 10);
        if (!minutos || minutos <= 0) { alert('Informe quantos minutos você estudou.'); setSalvando(false); return; }
        const inicio = new Date(dataManual).toISOString();
        const fim = new Date(new Date(dataManual).getTime() + minutos * 60000).toISOString();
        const indice = materias.findIndex((m) => m.id === materiaId);
        const dados = { ...comum, plano_id: plano.id, inicio, fim, minutos, volta: plano.volta_atual, bloco_indice: indice >= 0 ? indice : null, segundos_pausados: 0 };
        const id = await registrarSessaoManual(dados);
        concluida = { ...(dados as SessaoEstudo), id, status: 'concluida', created_at: new Date().toISOString() };
      }
      onMudou(concluida);
      onFechar();
    } catch (err) {
      console.error('Erro salvando sessão:', err);
      alert('Não deu pra salvar a sessão agora.');
    } finally {
      setSalvando(false);
    }
  }

  async function descartar() {
    if (sessao && !confirm('Descartar esta sessão? O tempo marcado será perdido.')) return;
    if (sessao) await descartarSessao(sessao.id);
    onMudou();
    onFechar();
  }

  const posicao = materia ? materias.indexOf(materia) + 1 : null;

  return (
    <div className="fixed inset-0 bg-black/25 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onFechar}>
      <div className="w-full max-w-[490px] max-h-[92vh] overflow-y-auto bg-white rounded-3xl p-6 sm:p-7 shadow-[0_20px_50px_-12px_rgba(45,35,66,0.18)] border border-outline-variant/30 flex flex-col gap-5" onClick={(e) => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="flex flex-col gap-2 border-b border-surface-container-high pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-primary-container/50 flex items-center justify-center text-primary"><span className="material-symbols-outlined">timer</span></div>
              <h2 className="text-2xl font-bold tracking-tight text-on-surface">Registrar Sessão</h2>
            </div>
            <button type="button" onClick={onFechar} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"><span className="material-symbols-outlined text-[20px]">close</span></button>
          </div>
          {materia && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-tertiary-container/60 text-on-tertiary-container text-xs font-bold w-fit">
              <span className="material-symbols-outlined text-[15px]">repeat</span> Volta {plano.volta_atual} · Bloco {posicao} de {materias.length} ({materia.nome.length > 28 ? `${materia.nome.slice(0, 28)}…` : materia.nome})
            </span>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {/* Matéria e conteúdo */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-on-surface-variant tracking-wide">Matéria &amp; conteúdo</label>
            <div className="bg-surface-container-low rounded-xl p-3 border border-outline-variant/20 flex flex-col gap-1.5">
              <select value={materiaId} onChange={(e) => { setMateriaId(e.target.value); const m = materias.find((x) => x.id === e.target.value); setTopicoId(m?.topico_atual_id || ''); setOndeParei(m?.onde_parei || ''); }} className="bg-transparent font-bold text-sm text-on-surface -ml-1">
                {materias.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
              {topicos.length > 0 && (
                <div className="flex items-center gap-1.5 pl-1">
                  <span className="material-symbols-outlined text-[14px] text-primary/70 shrink-0">bookmark</span>
                  <select value={topicoId} onChange={(e) => setTopicoId(e.target.value)} className="bg-transparent text-xs text-on-surface-variant font-medium flex-1 min-w-0">
                    <option value="">Tópico (opcional)</option>
                    {topicos.map((t, i) => <option key={t.id} value={t.id}>{t.texto} (tópico {i + 1} de {topicos.length})</option>)}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Tipo */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-on-surface-variant tracking-wide">Tipo de estudo</span>
            <div className="flex flex-wrap gap-1.5">
              {TIPOS.map((t) => (
                <button key={t.valor} type="button" onClick={() => setTipo(t.valor)} className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${tipo === t.valor ? 'bg-primary text-on-primary shadow-sm font-bold' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'}`}>{t.label}</button>
              ))}
            </div>
          </div>

          {/* Cronômetro / manual */}
          <div className="bg-surface-container-low/70 rounded-2xl p-3.5 border border-outline-variant/30 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-surface-container pb-2">
              <div className="flex items-center gap-1 bg-surface-container p-0.5 rounded-lg text-xs font-semibold">
                <button type="button" onClick={() => setModo('cronometro')} className={`px-2.5 py-1 rounded ${modo === 'cronometro' ? 'bg-white text-primary shadow-sm' : 'text-on-surface-variant'}`}>Cronômetro</button>
                <button type="button" disabled={!!sessao} onClick={() => setModo('manual')} className={`px-2.5 py-1 rounded disabled:opacity-40 ${modo === 'manual' ? 'bg-white text-primary shadow-sm' : 'text-on-surface-variant'}`}>Tempo manual</button>
              </div>
              {sessao && <span className={`text-[11px] font-bold flex items-center gap-1 ${sessao.pausado_em ? 'text-amber-700' : 'text-secondary'}`}><span className={`w-1.5 h-1.5 rounded-full ${sessao.pausado_em ? 'bg-amber-500' : 'bg-secondary animate-pulse'}`} /> {sessao.pausado_em ? 'Pausada' : 'Sessão ativa'}</span>}
            </div>
            {modo === 'cronometro' ? (
              sessao ? (
                <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                  <div>
                    <span className="text-[34px] leading-tight font-extrabold text-on-surface tabular-nums">{formatarCronometro(segundos)}</span>
                    <span className="block text-[11px] text-on-surface-variant">Tempo líquido desta sessão{materia ? ` · bloco de ${formatarMinutos(materia.minutos_por_volta)}` : ''}</span>
                    <span className="block text-[10px] text-outline">Pode fechar esta janela: a contagem continua salva.</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => ajustar(-5)} title="Tirar 5 min" className="w-9 h-9 rounded-xl bg-white border border-outline-variant/30 text-xs font-bold">-5m</button>
                    <button type="button" onClick={() => ajustar(5)} title="Somar 5 min" className="w-9 h-9 rounded-xl bg-white border border-outline-variant/30 text-xs font-bold">+5m</button>
                    <button type="button" onClick={pausarOuRetomar} className="h-9 px-3 rounded-xl bg-primary/10 border border-primary/20 text-primary font-bold text-xs flex items-center gap-1">
                      <span className="material-symbols-outlined text-[16px]">{sessao.pausado_em ? 'play_arrow' : 'pause'}</span>{sessao.pausado_em ? 'Retomar' : 'Pausar'}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={iniciar} disabled={salvando || !materiaId} className="w-full py-3 rounded-xl bg-primary text-on-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                  <span className="material-symbols-outlined">play_arrow</span> Iniciar cronômetro
                </button>
              )
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-[11px] font-medium text-on-surface-variant">Minutos estudados<input value={minutosManual} onChange={(e) => setMinutosManual(e.target.value.replace(/\D/g, ''))} placeholder="60" className="mt-1 w-full bg-white border border-outline-variant/40 rounded-lg px-3 py-1.5 text-sm font-bold" /></label>
                <label className="text-[11px] font-medium text-on-surface-variant">Quando começou<input type="datetime-local" value={dataManual} onChange={(e) => setDataManual(e.target.value)} className="mt-1 w-full bg-white border border-outline-variant/40 rounded-lg px-2 py-1.5 text-xs" /></label>
              </div>
            )}
          </div>

          {/* Questões */}
          <div className="bg-surface-container-low/40 rounded-xl p-3 border border-outline-variant/20 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-on-surface-variant flex items-center gap-1"><span className="material-symbols-outlined text-[16px] text-primary">quiz</span> Questões praticadas</span>
              {totalQ > 0 && <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold">{Math.round((totalA / totalQ) * 100)}% de acerto</span>}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant bg-white rounded-lg px-2.5 py-1.5">
              <span className="material-symbols-outlined text-[14px] text-secondary">sync</span>
              {banco == null ? 'Conferindo o Banco de Questões...' : banco.total > 0 ? <span><strong className="text-on-surface">{banco.total}</strong> questões no Banco de Questões nesta sessão ({banco.acertos} acertos) — entram automaticamente.</span> : 'Nenhuma questão desta matéria no Banco de Questões nesta sessão.'}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] font-medium text-on-surface-variant">Fora do sistema<input value={questoesFora} onChange={(e) => setQuestoesFora(e.target.value.replace(/\D/g, ''))} placeholder="0" className="mt-1 w-full bg-white border border-outline-variant/40 rounded-lg px-3 py-1.5 text-sm font-bold" /></label>
              <label className="text-[11px] font-medium text-on-surface-variant">Acertos<input value={acertosFora} onChange={(e) => setAcertosFora(e.target.value.replace(/\D/g, ''))} placeholder="0" className="mt-1 w-full bg-white border border-outline-variant/40 rounded-lg px-3 py-1.5 text-sm font-bold text-secondary" /></label>
              <label className="text-[11px] font-medium text-on-surface-variant">Onde<input value={fonteQuestoes} onChange={(e) => setFonteQuestoes(e.target.value)} placeholder="site, livro…" className="mt-1 w-full bg-white border border-outline-variant/40 rounded-lg px-2 py-1.5 text-xs" /></label>
            </div>
          </div>

          {/* Material de apoio */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-on-surface-variant tracking-wide">Material de apoio usado</span>
            {materiais.length > 0 && (
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {[...materiaisDaMateria, ...outrosMateriais].map((m) => {
                  const sel = materialIds.includes(m.id);
                  return (
                    <button key={m.id} type="button" onClick={() => setMaterialIds((a) => (sel ? a.filter((x) => x !== m.id) : [...a, m.id]))} className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 border ${sel ? 'bg-primary text-on-primary border-primary' : 'bg-white text-on-surface-variant border-outline-variant/40'}`}>
                      <span className="material-symbols-outlined text-[13px]">{TIPO_MATERIAL[m.tipo].icone}</span><span className="max-w-[140px] truncate">{m.titulo}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <input value={materialTexto} onChange={(e) => setMaterialTexto(e.target.value)} placeholder="Outro material (ex.: videoaula do prof. X, NotebookLM sobre furto e roubo)" className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl px-2.5 py-1.5 text-xs" />
          </div>

          {/* Onde parei */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-on-surface-variant tracking-wide">Onde parei para a próxima sessão</label>
            <textarea value={ondeParei} onChange={(e) => setOndeParei(e.target.value)} rows={2} placeholder="Ex.: parei na questão 14 sobre roubo impróprio; próximo: jurisprudência" className="w-full bg-surface-container-low border border-outline-variant/30 rounded-xl p-2.5 text-xs resize-none" />
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center justify-between pt-2 border-t border-surface-container-high gap-3">
          <button type="button" onClick={descartar} className="px-4 py-2.5 rounded-full text-xs font-semibold text-on-surface-variant hover:bg-surface-container">{sessao ? 'Descartar' : 'Cancelar'}</button>
          {(sessao || modo === 'manual') && (
            <button type="button" onClick={finalizar} disabled={salvando} className="flex-1 py-2.5 px-5 rounded-full bg-primary text-on-primary font-bold text-xs flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(122,83,101,0.25)] disabled:opacity-50">
              <span className="material-symbols-outlined text-[18px]">check_circle</span> {salvando ? 'Salvando...' : sessao ? 'Finalizar e salvar sessão' : 'Salvar sessão'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
