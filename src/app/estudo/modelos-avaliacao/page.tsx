'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CabecalhoSecao } from '@/components/estudo/CabecalhoSecao';
import { Button } from '@/components/ui';
import { ModeloMarkdownModal } from '@/components/estudo/ModeloMarkdownModal';
import { listarModelosAvaliacao, salvarModeloAvaliacao, apagarModeloAvaliacao, resumirRegrasProva } from '@/lib/supabase/estudo-modelos-avaliacao';
import { parseMarkdownRegrasProva, normalizarTexto } from '@/lib/estudo/parseMarkdownRegrasProva';
import { UFS, MESES_ABREV, ordenarModelos, rotuloMesAno } from '@/lib/estudo/modelosBanca';
import type { ModeloAvaliacao } from '@/types/estudo';

const campo = 'bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2 focus:border-secondary focus:outline-none text-sm';

type Rascunho = {
  id: string | null;
  banca: string; nome: string; orgao: string; certame: string; cargo_referencia: string;
  uf: string; mes: string; ano: string; markdown: string;
};

const rascunhoDe = (m: ModeloAvaliacao | null): Rascunho => ({
  id: m?.id ?? null,
  banca: m?.banca ?? '', nome: m?.nome ?? '', orgao: m?.orgao ?? '', certame: m?.certame ?? '',
  cargo_referencia: m?.cargo_referencia ?? '', uf: m?.uf ?? '',
  mes: m?.mes ? String(m.mes) : '', ano: m?.ano ? String(m.ano) : '', markdown: m?.markdown ?? '',
});

/** Regras por banca (02/out/2026) — histórico de modelos de avaliação:
 *  cada banca aplica regras diferentes conforme certame, UF, mês e ano.
 *  Aqui o dono consulta, edita (revalidando o Markdown com o parser),
 *  duplica e apaga os modelos; aplicar a um cargo é na tela da prova. */
export default function ModelosAvaliacaoPage({ searchParams }: { searchParams?: { banca?: string } }) {
  const [modelos, setModelos] = useState<ModeloAvaliacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [filtroBanca, setFiltroBanca] = useState(searchParams?.banca ?? '');
  const [filtroUf, setFiltroUf] = useState('');
  const [filtroAno, setFiltroAno] = useState('');
  const [vendo, setVendo] = useState<ModeloAvaliacao | null>(null);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setModelos(await listarModelosAvaliacao());
    setCarregando(false);
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  /** Bancas distintas (agrupadas sem acento/maiúscula), com contagem. */
  const bancas = useMemo(() => {
    const mapa = new Map<string, { nome: string; total: number }>();
    for (const m of modelos) {
      const k = normalizarTexto(m.banca);
      const atual = mapa.get(k);
      if (atual) atual.total += 1;
      else mapa.set(k, { nome: m.banca, total: 1 });
    }
    return Array.from(mapa.entries()).map(([chave, v]) => ({ chave, ...v })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [modelos]);

  const anos = useMemo(() => Array.from(new Set(modelos.map((m) => m.ano).filter((a): a is number => a != null))).sort((a, b) => b - a), [modelos]);
  const ufsUsadas = useMemo(() => Array.from(new Set(modelos.map((m) => m.uf).filter((u): u is string => !!u))).sort(), [modelos]);

  const grupos = useMemo(() => {
    const alvoBanca = filtroBanca ? normalizarTexto(filtroBanca) : null;
    const filtrados = modelos.filter((m) =>
      (!alvoBanca || normalizarTexto(m.banca) === alvoBanca)
      && (!filtroUf || m.uf === filtroUf)
      && (!filtroAno || String(m.ano ?? '') === filtroAno));
    return bancas
      .map((b) => ({ ...b, itens: ordenarModelos(filtrados.filter((m) => normalizarTexto(m.banca) === b.chave), filtroUf || null) }))
      .filter((g) => g.itens.length > 0);
  }, [modelos, bancas, filtroBanca, filtroUf, filtroAno]);

  const previa = useMemo(() => {
    if (!editando?.markdown.trim()) return null;
    const p = parseMarkdownRegrasProva(editando.markdown);
    return { avisos: p.avisos, resumo: resumirRegrasProva(p), vazio: p.regras.length === 0 && !p.discursiva && !p.prova.formato_questoes && !p.prova.formula_nota_final };
  }, [editando?.markdown]);

  async function salvar() {
    if (!editando) return;
    if (!editando.banca.trim() || !editando.nome.trim() || !editando.markdown.trim()) {
      setErro('Banca, nome e Markdown são obrigatórios.');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const num = (v: string) => (v.trim() ? Number(v) : null);
      await salvarModeloAvaliacao({
        banca: editando.banca, nome: editando.nome,
        orgao: editando.orgao.trim() || null, certame: editando.certame.trim() || null,
        cargo_referencia: editando.cargo_referencia.trim() || null,
        uf: editando.uf || null, mes: num(editando.mes), ano: num(editando.ano),
        markdown: editando.markdown,
      }, editando.id ?? undefined);
      setEditando(null);
      await carregar();
    } catch (e) {
      console.error('Erro salvando modelo:', e);
      setErro('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setSalvando(false);
    }
  }

  async function duplicar(m: ModeloAvaliacao) {
    try {
      await salvarModeloAvaliacao({
        banca: m.banca, nome: `${m.nome} (cópia)`, orgao: m.orgao, certame: m.certame,
        cargo_referencia: m.cargo_referencia, uf: m.uf, mes: m.mes, ano: m.ano,
        markdown: m.markdown, concurso_origem_id: m.concurso_origem_id,
      });
      await carregar();
    } catch (e) {
      console.error('Erro duplicando modelo:', e);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    }
  }

  async function apagar(m: ModeloAvaliacao) {
    if (!window.confirm(`Apagar o modelo "${m.nome}"?\n\nAs fases onde ele já foi aplicado mantêm as regras gravadas — só perdem o vínculo com o modelo.`)) return;
    if (await apagarModeloAvaliacao(m.id)) await carregar();
    else alert('Não deu pra apagar agora. Tenta de novo em instantes.');
  }

  if (carregando) {
    return <div className="pt-6 pb-8"><div className="rounded-3xl bg-surface-container-high animate-pulse-soft" style={{ height: 300 }} /></div>;
  }

  return (
    <div className="pt-6 pb-16 space-y-6">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <CabecalhoSecao icon="gavel" rotulo="ESTUDO" titulo="Regras por banca" colorKey="secondary-light" />
          <p className="text-on-surface-variant text-sm mt-1 max-w-2xl">
            Histórico de como cada banca calcula a nota — pode mudar conforme o certame, a UF, o mês e o ano. Os modelos são criados ao importar as
            regras de uma prova e aplicados a qualquer cargo na tela da prova.
          </p>
        </div>
        <Button size="sm" icon="add" onClick={() => { setErro(null); setEditando(rascunhoDe(null)); }}>Novo modelo</Button>
      </div>

      {/* Filtros */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/30 estudo-shadow grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-outline font-bold">Banca</span>
          <select value={filtroBanca ? normalizarTexto(filtroBanca) : ''} onChange={(e) => setFiltroBanca(bancas.find((b) => b.chave === e.target.value)?.nome ?? '')} className={campo}>
            <option value="">Todas ({modelos.length})</option>
            {bancas.map((b) => <option key={b.chave} value={b.chave}>{b.nome} ({b.total})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-outline font-bold">UF</span>
          <select value={filtroUf} onChange={(e) => setFiltroUf(e.target.value)} className={campo}>
            <option value="">Todas</option>
            {ufsUsadas.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-outline font-bold">Ano</span>
          <select value={filtroAno} onChange={(e) => setFiltroAno(e.target.value)} className={campo}>
            <option value="">Todos</option>
            {anos.map((a) => <option key={a} value={String(a)}>{a}</option>)}
          </select>
        </label>
      </section>

      {modelos.length === 0 ? (
        <div className="bg-surface-container-low rounded-2xl p-8 border border-dashed border-outline-variant/50 text-center space-y-2">
          <span className="material-symbols-outlined text-3xl text-outline">history_edu</span>
          <p className="text-sm text-on-surface-variant">
            Nenhum modelo registrado ainda. Na tela de uma prova, use <strong>Importar regras da prova</strong> com &quot;Registrar no histórico da banca&quot;
            marcado — ou crie um aqui em <strong>Novo modelo</strong>.
          </p>
          <Link href="/estudo" className="text-primary text-sm font-bold">Ir para os concursos</Link>
        </div>
      ) : grupos.length === 0 ? (
        <p className="text-sm text-on-surface-variant text-center py-8">Nenhum modelo com esses filtros.</p>
      ) : (
        grupos.map((g) => (
          <section key={g.chave} className="space-y-3">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-headline font-bold text-on-surface">{g.nome}</h2>
              <span className="text-xs bg-surface-container px-3 py-1 rounded-full text-outline font-bold">{g.itens.length} modelo(s)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {g.itens.map((m) => (
                <article key={m.id} className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/30 estudo-shadow flex flex-col gap-3">
                  <div>
                    <h3 className="font-bold text-on-surface text-sm">{m.nome}</h3>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {m.uf && <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold">{m.uf}</span>}
                      {(m.mes || m.ano) && <span className="px-2 py-0.5 rounded-full bg-tertiary-container/60 text-on-tertiary-container text-[11px] font-bold">{rotuloMesAno(m.mes, m.ano)}</span>}
                      {m.cargo_referencia && <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[11px]">{m.cargo_referencia}</span>}
                    </div>
                    {(m.orgao || m.certame) && <p className="text-xs text-outline mt-1.5">{[m.orgao, m.certame].filter(Boolean).join(' · ')}</p>}
                    {m.resumo && <p className="text-xs text-on-surface-variant mt-1">{m.resumo}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2 mt-auto pt-2 border-t border-outline-variant/20">
                    <button type="button" onClick={() => setVendo(m)} className="inline-flex items-center gap-1 text-xs font-bold text-primary"><span className="material-symbols-outlined text-sm">visibility</span> Ver</button>
                    <button type="button" onClick={() => { setErro(null); setEditando(rascunhoDe(m)); }} className="inline-flex items-center gap-1 text-xs font-bold text-primary"><span className="material-symbols-outlined text-sm">edit</span> Editar</button>
                    <button type="button" onClick={() => duplicar(m)} className="inline-flex items-center gap-1 text-xs font-bold text-primary"><span className="material-symbols-outlined text-sm">content_copy</span> Duplicar</button>
                    <button type="button" onClick={() => apagar(m)} className="inline-flex items-center gap-1 text-xs font-bold text-error ml-auto"><span className="material-symbols-outlined text-sm">delete</span> Apagar</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}

      {vendo && <ModeloMarkdownModal modelo={vendo} onFechar={() => setVendo(null)} />}

      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={() => !salvando && setEditando(null)}>
          <div className="bg-surface-container-lowest w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl shadow-xl border border-outline-variant/30 p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-headline font-bold text-on-surface">{editando.id ? 'Editar modelo' : 'Novo modelo'}</h3>
              <button type="button" onClick={() => setEditando(null)} disabled={salvando} className="text-on-surface-variant" aria-label="Fechar">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {([
                ['banca', 'Banca *'], ['nome', 'Nome do modelo *'], ['orgao', 'Órgão'], ['certame', 'Certame / edital'], ['cargo_referencia', 'Cargo de referência'],
              ] as const).map(([k, rotulo]) => (
                <label key={k} className="flex flex-col gap-1">
                  <span className="text-xs text-outline font-bold">{rotulo}</span>
                  <input value={editando[k]} onChange={(e) => setEditando({ ...editando, [k]: e.target.value })} className={campo} list={k === 'banca' ? 'bancas-modelos' : undefined} />
                </label>
              ))}
              <label className="flex flex-col gap-1">
                <span className="text-xs text-outline font-bold">UF</span>
                <select value={editando.uf} onChange={(e) => setEditando({ ...editando, uf: e.target.value })} className={campo}>
                  <option value="">— (nacional / não informado)</option>
                  {UFS.map((u) => <option key={u.sigla} value={u.sigla}>{u.sigla} — {u.nome}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-outline font-bold">Mês</span>
                <select value={editando.mes} onChange={(e) => setEditando({ ...editando, mes: e.target.value })} className={campo}>
                  <option value="">—</option>
                  {MESES_ABREV.map((m, i) => <option key={m} value={String(i + 1)}>{m}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-outline font-bold">Ano</span>
                <input type="number" min={1990} max={2100} value={editando.ano} onChange={(e) => setEditando({ ...editando, ano: e.target.value })} className={campo} />
              </label>
            </div>
            <datalist id="bancas-modelos">{bancas.map((b) => <option key={b.chave} value={b.nome} />)}</datalist>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-outline font-bold">Markdown das regras (mesmo formato da importação)</span>
              <textarea
                value={editando.markdown}
                onChange={(e) => setEditando({ ...editando, markdown: e.target.value })}
                className="w-full h-64 bg-surface-container-low border border-outline-variant rounded-lg p-3 focus:border-secondary focus:outline-none resize-y font-mono text-xs"
              />
            </label>
            {previa && (
              <div className="rounded-lg p-3 bg-surface-container-low space-y-1">
                <p className="text-xs"><span className="text-outline">Resumo: </span><strong>{previa.resumo || '—'}</strong></p>
                {previa.vazio && <p className="text-xs text-error">Não reconheci regras nesse Markdown — confira se segue o formato (# Prova, ## Disciplina, # Discursiva).</p>}
                {previa.avisos.length > 0 && (
                  <ul className="text-xs text-on-surface-variant list-disc pl-5">
                    {previa.avisos.map((a, i) => <li key={i}>{a}</li>)}
                  </ul>
                )}
              </div>
            )}
            {editando.id && (
              <p className="text-xs text-on-surface-variant">Editar o modelo não muda as fases onde ele já foi aplicado — para atualizar uma fase, aplique de novo na tela da prova.</p>
            )}
            {erro && <p className="text-error text-sm bg-error-container/40 rounded-lg p-3">{erro}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditando(null)} disabled={salvando}>Cancelar</Button>
              <Button size="sm" icon="save" onClick={salvar} isLoading={salvando}>Salvar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
