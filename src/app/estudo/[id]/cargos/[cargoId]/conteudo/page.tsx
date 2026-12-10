'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { ConteudoNode } from '@/components/estudo/ConteudoNode';
import { SeletorBlocoDisciplina } from '@/components/estudo/SeletorBlocoDisciplina';
import { getCargoById, getConcursoById, getConteudoProgramatico, montarArvoreConteudo, createConteudoItem, updateConteudoItem } from '@/lib/supabase/estudo';
import { BLOCOS_PADRAO, blocosDasDisciplinas, normalizarNomeBloco, sincronizarRegrasPorGrupo } from '@/lib/supabase/estudo-grupos';
import type { Cargo, Concurso, ConteudoItemComFilhos } from '@/types/estudo';

export default function ConteudoProgramaticoPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [cargo, setCargo] = useState<Cargo | null>(null);
  const [concurso, setConcurso] = useState<Concurso | null>(null);
  const [arvore, setArvore] = useState<ConteudoItemComFilhos[]>([]);
  const [loading, setLoading] = useState(true);
  const [novaDisciplina, setNovaDisciplina] = useState('');
  const [adicionando, setAdicionando] = useState(false);
  const [menuAberto, setMenuAberto] = useState(false);
  const [salvandoBlocoId, setSalvandoBlocoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const [cg, itens] = await Promise.all([getCargoById(params.cargoId), getConteudoProgramatico(params.cargoId)]);
    setCargo(cg);
    setArvore(montarArvoreConteudo(itens));
    if (cg) setConcurso(await getConcursoById(cg.concurso_id));
    setLoading(false);
  }, [params.cargoId]);

  useEffect(() => { carregar(); }, [carregar]);

  useEffect(() => {
    if (!menuAberto) return;
    const fechar = () => setMenuAberto(false);
    document.addEventListener('click', fechar);
    return () => document.removeEventListener('click', fechar);
  }, [menuAberto]);

  // Opções do seletor de Bloco: os dois padrão + os já usados no cargo
  // (sem repetir variações de singular/plural/acento).
  const opcoesBloco = useMemo(() => {
    const out: string[] = [];
    const vistos = new Set<string>();
    for (const b of [...BLOCOS_PADRAO, ...blocosDasDisciplinas(arvore)]) {
      const n = normalizarNomeBloco(b);
      if (!vistos.has(n)) { vistos.add(n); out.push(b); }
    }
    return out;
  }, [arvore]);

  // Disciplinas agrupadas por bloco (ordem: padrão, depois os outros na
  // ordem em que aparecem, "Sem bloco" por último). Guarda o índice
  // global pra cor do ícone continuar a mesma.
  const gruposVisuais = useMemo(() => {
    const mapa = new Map<string, { titulo: string | null; itens: { no: ConteudoItemComFilhos; indice: number }[] }>();
    arvore.forEach((no, indice) => {
      const chave = normalizarNomeBloco(no.grupo) || '';
      const titulo = chave ? opcoesBloco.find((o) => normalizarNomeBloco(o) === chave) ?? no.grupo!.trim() : null;
      if (!mapa.has(chave)) mapa.set(chave, { titulo, itens: [] });
      mapa.get(chave)!.itens.push({ no, indice });
    });
    const ordemChaves = opcoesBloco.map((o) => normalizarNomeBloco(o));
    return Array.from(mapa.entries())
      .sort(([a], [b]) => {
        if (a === '') return 1;
        if (b === '') return -1;
        return ordemChaves.indexOf(a) - ordemChaves.indexOf(b);
      })
      .map(([chave, g]) => ({ chave, ...g }));
  }, [arvore, opcoesBloco]);
  const temAlgumBloco = gruposVisuais.some((g) => g.chave !== '');

  async function handleMudarBloco(disciplinaId: string, grupo: string | null) {
    setSalvandoBlocoId(disciplinaId);
    try {
      await updateConteudoItem(disciplinaId, { grupo });
      // A regra de aprovação com o mesmo nome do bloco passa a cobrir
      // essa disciplina sozinha (e a de outro bloco perde).
      await sincronizarRegrasPorGrupo(params.cargoId);
      await carregar();
    } catch (err) {
      console.error('Erro ao mudar bloco da disciplina:', err);
      alert('Não deu pra mudar o bloco agora. Tenta de novo em instantes.');
    } finally {
      setSalvandoBlocoId(null);
    }
  }

  async function handleAdicionarDisciplina() {
    if (!novaDisciplina.trim()) return;
    setAdicionando(true);
    try {
      await createConteudoItem({
        cargo_id: params.cargoId,
        parent_id: null,
        texto: novaDisciplina.trim(),
        ordem: arvore.length,
      });
      setNovaDisciplina('');
      await carregar();
    } catch (err) {
      console.error('Erro ao adicionar disciplina:', err);
      alert('Não deu pra adicionar agora. Tenta de novo em instantes.');
    } finally {
      setAdicionando(false);
    }
  }

  if (loading) {
    return <div className="pt-6 animate-pulse h-64 bg-surface-container-high rounded-lg" />;
  }

  if (!cargo) {
    return (
      <div className="text-center py-12">
        <p className="text-body-md text-outline mb-4">Cargo não encontrado</p>
        <Button variant="primary" onClick={() => router.push(`/estudo/${params.id}`)}>Voltar</Button>
      </div>
    );
  }

  return (
    <div className="pt-6 pb-8 relative">

      <Link href={`/estudo/${params.id}/cargos/${cargo.id}`} className="text-primary text-sm font-bold flex items-center gap-1 mb-6">
        <span className="material-symbols-outlined text-base">arrow_back</span> Voltar ao cargo
      </Link>

      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-surface-container-high pb-6">
        <div className="flex-1">
          {concurso && <p className="text-label-sm font-bold text-on-surface-variant uppercase mb-1" style={{ letterSpacing: '0.05em' }}>Concurso: {concurso.nome}</p>}
          <h1 className="font-headline font-extrabold text-2xl md:text-3xl text-primary">{cargo.nome_cargo}</h1>
          <p className="text-on-surface-variant mt-1">Conteúdo Programático Estruturado</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-surface-container-low rounded-full p-1 shadow-sm border border-surface-container-high">
            <input
              value={novaDisciplina}
              onChange={(e) => setNovaDisciplina(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdicionarDisciplina()}
              placeholder="Nova Disciplina..."
              className="bg-transparent border-none focus:ring-0 focus:outline-none px-4 py-2 w-48"
            />
            <button
              type="button"
              onClick={handleAdicionarDisciplina}
              disabled={adicionando}
              className="bg-primary text-on-primary rounded-full w-10 h-10 flex items-center justify-center transition-colors shadow-sm shrink-0 disabled:opacity-60"
              aria-label="Adicionar disciplina"
            >
              <span className="material-symbols-outlined">add</span>
            </button>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setMenuAberto((v) => !v); }}
              className="p-2 text-on-surface-variant hover:bg-surface-container-high rounded-full transition-colors"
              aria-label="Mais opções"
            >
              <span className="material-symbols-outlined">more_vert</span>
            </button>
            {menuAberto && (
              <div className="absolute right-0 top-11 z-20 rounded-xl bg-surface-container-lowest shadow-xl overflow-hidden" style={{ minWidth: 220 }} onClick={(e) => e.stopPropagation()}>
                <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo/importar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-primary-container/20 flex items-center gap-3">
                  <span className="material-symbols-outlined text-primary text-lg">upload_file</span> Importar (colar Markdown)
                </Link>
                <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo/copiar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-primary-container/20 flex items-center gap-3 border-t border-surface-container-high">
                  <span className="material-symbols-outlined text-primary text-lg">content_copy</span> Copiar de outro cargo
                </Link>
                <Link href={`/estudo/${params.id}/cargos/${params.cargoId}/conteudo/compartilhar`} className="w-full text-left px-4 py-3 text-sm font-bold hover:bg-primary-container/20 flex items-center gap-3 border-t border-surface-container-high">
                  <span className="material-symbols-outlined text-primary text-lg">share</span> Compartilhar
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {arvore.length === 0 ? (
        <div className="bg-surface-container rounded-2xl p-6 border border-dashed border-outline-variant/60 flex flex-col items-center text-center gap-2">
          <span className="material-symbols-outlined text-3xl text-outline">menu_book</span>
          <p className="text-on-surface-variant text-sm">Nenhuma disciplina cadastrada ainda.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {gruposVisuais.map((g) => {
            const irmaos = g.itens.map((x) => x.no);
            return (
              <section key={g.chave || 'sem-bloco'} className="space-y-4">
                {temAlgumBloco && (
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-secondary text-lg">{g.chave ? 'folder' : 'folder_off'}</span>
                    <h3 className="text-label-sm font-bold uppercase text-on-surface-variant" style={{ letterSpacing: '0.05em' }}>
                      {g.titulo ?? 'Sem bloco'}
                    </h3>
                    <span className="text-xs text-outline">· {g.itens.length} disciplina{g.itens.length === 1 ? '' : 's'}</span>
                    <div className="flex-1 border-b border-surface-container-high ml-1" />
                  </div>
                )}
                {g.itens.map(({ no, indice }, pos) => (
                  <ConteudoNode
                    key={no.id}
                    no={no}
                    cargoId={params.cargoId}
                    profundidade={0}
                    onChange={carregar}
                    indiceRaiz={indice}
                    irmaos={irmaos}
                    posicao={pos}
                    extraCabecalho={
                      <SeletorBlocoDisciplina
                        valor={no.grupo}
                        opcoes={opcoesBloco}
                        desabilitado={salvandoBlocoId === no.id}
                        onMudar={(novo) => handleMudarBloco(no.id, novo)}
                      />
                    }
                  />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
