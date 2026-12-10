'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, BarraProgressoLote } from '@/components/ui';
import { createFase } from '@/lib/supabase/estudo';
import { TIPOS_PROVA, TIPOS_ADMINISTRATIVA } from '@/components/estudo/FaseForm';
import type { ModeloPagina } from '@/components/estudo/FaseForm';

interface Linha {
  categoria: 'prova' | 'administrativa';
  tipoPredefinido: string;
  tipoCustom: string;
  data: string;
}

function linhaVazia(): Linha {
  return { categoria: 'prova', tipoPredefinido: TIPOS_PROVA[0].nome, tipoCustom: '', data: '' };
}

/** Cadastrar Várias Fases de uma vez — pedido em
 *  17/set/2026: entrar uma por uma pra cadastro manual era
 *  repetitivo. Essa tela deixa adicionar N linhas (tipo + data) e
 *  cadastra todas de uma vez, na ordem que aparecem. Pra colar o
 *  cronograma inteiro de uma vez a partir de uma imagem/PDF, o
 *  caminho continua sendo "Importar Cronograma" (Markdown) — essa
 *  tela aqui é pro cadastro manual mesmo, só que em lote. */
export default function VariasFasesPage({ params }: { params: { id: string; cargoId: string } }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([linhaVazia()]);
  const [salvando, setSalvando] = useState(false);
  const [progresso, setProgresso] = useState({ processados: 0, total: 0 });

  function atualizarLinha(i: number, mudanca: Partial<Linha>) {
    setLinhas((prev) => prev.map((l, j) => (j === i ? { ...l, ...mudanca } : l)));
  }

  function adicionarLinha() {
    setLinhas((prev) => [...prev, linhaVazia()]);
  }

  function removerLinha(i: number) {
    setLinhas((prev) => prev.filter((_, j) => j !== i));
  }

  function resolverNomeEModelo(linha: Linha): { nome: string; modelo: ModeloPagina } {
    if (linha.tipoPredefinido === 'outra') {
      return { nome: linha.tipoCustom.trim(), modelo: 'generico' };
    }
    const lista = linha.categoria === 'prova' ? TIPOS_PROVA : TIPOS_ADMINISTRATIVA;
    const match = lista.find((t) => t.nome === linha.tipoPredefinido)!;
    return { nome: match.nome, modelo: match.modelo };
  }

  const linhasValidas = linhas.filter((l) => resolverNomeEModelo(l).nome.length > 0);

  async function handleCadastrarTodas() {
    if (linhasValidas.length === 0) return;
    setSalvando(true);
    setProgresso({ processados: 0, total: linhasValidas.length });
    try {
      for (let i = 0; i < linhasValidas.length; i++) {
        const linha = linhasValidas[i];
        const { nome, modelo } = resolverNomeEModelo(linha);
        await createFase({
          cargo_id: params.cargoId,
          tipo_fase: nome,
          data_fase: linha.data || null,
          categoria: linha.categoria,
          modelo_pagina: modelo,
          situacao_usuario: 'aguardando',
        });
        setProgresso({ processados: i + 1, total: linhasValidas.length });
      }
      router.push(`/estudo/${params.id}/cargos/${params.cargoId}`);
    } catch (err) {
      console.error('Erro ao cadastrar várias fases:', err);
      alert('Não deu pra cadastrar todas agora. Confere quais já entraram e tenta de novo com o restante.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="pt-6 pb-16 max-w-3xl mx-auto space-y-5">
      <Link href={`/estudo/${params.id}/cargos/${params.cargoId}`} className="inline-flex items-center gap-1.5 text-primary font-bold text-sm hover:underline">
        <span className="material-symbols-outlined">arrow_back</span> Voltar ao Cargo
      </Link>

      <div>
        <h1 className="font-headline font-bold text-xl">Cadastrar Várias Fases</h1>
        <p className="text-on-surface-variant text-sm mt-1">
          Adicione quantas linhas precisar e cadastre tudo de uma vez, na ordem em que aparecem aqui. Pra colar o cronograma inteiro de uma
          imagem/PDF convertido em Markdown, use &quot;Importar Cronograma&quot; em vez dessa tela.
        </p>
      </div>

      {salvando ? (
        <BarraProgressoLote titulo="Cadastrando fases" processados={progresso.processados} total={progresso.total} unidade="fases" />
      ) : (
        <>
          <div className="space-y-3">
            {linhas.map((linha, i) => (
              <div key={i} className="bg-surface-container-lowest rounded-2xl p-4 border border-outline-variant/20 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-outline">Fase {i + 1}</span>
                  {linhas.length > 1 && (
                    <button type="button" onClick={() => removerLinha(i)} className="text-error text-xs font-bold flex items-center gap-1 hover:underline">
                      <span className="material-symbols-outlined text-sm">delete</span> Remover
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  {(['prova', 'administrativa'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => atualizarLinha(i, { categoria: cat, tipoPredefinido: cat === 'prova' ? TIPOS_PROVA[0].nome : TIPOS_ADMINISTRATIVA[0].nome })}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${linha.categoria === cat ? (cat === 'prova' ? 'bg-primary-container border-primary text-on-primary-container' : 'bg-secondary-container border-secondary text-on-secondary-container') : 'border-outline-variant text-on-surface-variant'}`}
                    >
                      {cat === 'prova' ? 'Prova' : 'Administrativa'}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <select
                      value={linha.tipoPredefinido}
                      onChange={(e) => atualizarLinha(i, { tipoPredefinido: e.target.value })}
                      className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm"
                    >
                      {(linha.categoria === 'prova' ? TIPOS_PROVA : TIPOS_ADMINISTRATIVA).map((t) => (
                        <option key={t.nome} value={t.nome}>{t.nome}</option>
                      ))}
                      <option value="outra">Outra (digitar nome)</option>
                    </select>
                    {linha.tipoPredefinido === 'outra' && (
                      <input
                        value={linha.tipoCustom}
                        onChange={(e) => atualizarLinha(i, { tipoCustom: e.target.value })}
                        placeholder="Nome da fase"
                        className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm mt-2"
                      />
                    )}
                  </div>
                  <input type="date" value={linha.data} onChange={(e) => atualizarLinha(i, { data: e.target.value })} className="w-full bg-surface-container-low rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>
            ))}
          </div>

          <button type="button" onClick={adicionarLinha} className="w-full py-2.5 rounded-full border-2 border-dashed border-outline-variant text-on-surface-variant text-sm font-bold hover:border-primary hover:text-primary transition-all flex items-center justify-center gap-1.5">
            <span className="material-symbols-outlined text-lg">add</span> Adicionar Outra Fase
          </button>

          <Button onClick={handleCadastrarTodas} disabled={linhasValidas.length === 0} className="w-full">
            Cadastrar {linhasValidas.length} Fase{linhasValidas.length !== 1 ? 's' : ''}
          </Button>
        </>
      )}
    </div>
  );
}
