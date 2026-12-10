'use client';

import { useState, type ReactNode } from 'react';
import { createConteudoItem, updateConteudoItem, deleteConteudoItem, duplicateConteudoItem } from '@/lib/supabase/estudo';
import { getGoalColorClasses, GOAL_COLOR_PALETTE } from '@/lib/utils/goalColors';
import type { ConteudoItemComFilhos } from '@/types/estudo';

interface ConteudoNodeProps {
  no: ConteudoItemComFilhos;
  cargoId: string;
  profundidade: number;
  onChange: () => void;
  indiceRaiz?: number;
  /** Irmãos (mesmo parent_id) e a posição deste nó entre eles — pedido
   *  em 31/ago/2026, pra poder reordenar tópicos/subtópicos
   *  dentro de uma disciplina/categoria. */
  irmaos?: ConteudoItemComFilhos[];
  posicao?: number;
  /** Conteúdo extra no cabeçalho da disciplina (só nível 0) — usado pro
   *  seletor de Bloco (02/out/2026). */
  extraCabecalho?: ReactNode;
}

export function ConteudoNode({ no, cargoId, profundidade, onChange, indiceRaiz = 0, irmaos = [no], posicao = 0, extraCabecalho }: ConteudoNodeProps) {
  // Pedido em 18/set/2026: entrar na tela de Conteúdo
  // Programático mostrando só as matérias, com os assuntos escondidos
  // até o usuário clicar na seta pra expandir — antes vinha tudo
  // aberto de uma vez, poluído com concursos grandes (150+ tópicos).
  const [colapsado, setColapsado] = useState(true);
  const [editando, setEditando] = useState(false);
  const [textoEdicao, setTextoEdicao] = useState(no.texto);
  const [adicionandoFilho, setAdicionandoFilho] = useState(false);
  const [textoNovoFilho, setTextoNovoFilho] = useState('');
  const [processando, setProcessando] = useState(false);

  async function mover(direcao: 'cima' | 'baixo') {
    const alvo = direcao === 'cima' ? posicao - 1 : posicao + 1;
    if (alvo < 0 || alvo >= irmaos.length) return;
    const irmaoAlvo = irmaos[alvo];
    setProcessando(true);
    try {
      await Promise.all([
        updateConteudoItem(no.id, { ordem: irmaoAlvo.ordem }),
        updateConteudoItem(irmaoAlvo.id, { ordem: no.ordem }),
      ]);
      onChange();
    } catch (err) {
      console.error('Erro ao reordenar item de conteúdo programático:', err);
      alert('Não deu pra reordenar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function salvarEdicao() {
    if (!textoEdicao.trim()) return;
    setProcessando(true);
    try {
      await updateConteudoItem(no.id, { texto: textoEdicao.trim() });
      setEditando(false);
      onChange();
    } catch (err) {
      console.error('Erro ao editar item de conteúdo programático:', err);
      alert('Não deu pra salvar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function adicionarFilho() {
    if (!textoNovoFilho.trim()) return;
    setProcessando(true);
    try {
      await createConteudoItem({
        cargo_id: cargoId,
        parent_id: no.id,
        texto: textoNovoFilho.trim(),
        ordem: no.filhos.length,
      });
      setTextoNovoFilho('');
      setAdicionandoFilho(false);
      setColapsado(false);
      onChange();
    } catch (err) {
      console.error('Erro ao adicionar sub-tópico:', err);
      alert('Não deu pra adicionar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function duplicar() {
    setProcessando(true);
    try {
      await duplicateConteudoItem(cargoId, no);
      onChange();
    } catch (err) {
      console.error('Erro ao duplicar item de conteúdo programático:', err);
      alert('Não deu pra duplicar agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  async function excluir() {
    const temFilhos = no.filhos.length > 0;
    const confirmado = confirm(
      temFilhos
        ? `Excluir "${no.texto}"? Isso apaga também os ${no.filhos.length} sub-itens dele.`
        : `Excluir "${no.texto}"?`
    );
    if (!confirmado) return;
    setProcessando(true);
    try {
      await deleteConteudoItem(no.id);
      onChange();
    } catch (err) {
      console.error('Erro ao excluir item de conteúdo programático:', err);
      alert('Não deu pra excluir agora. Tenta de novo em instantes.');
    } finally {
      setProcessando(false);
    }
  }

  const acoes = (
    <div className="flex items-center gap-1 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
      <button type="button" onClick={() => mover('cima')} disabled={processando || posicao === 0} className="text-on-surface-variant hover:text-primary p-1 rounded-full disabled:opacity-30" aria-label="Mover pra cima">
        <span className="material-symbols-outlined text-lg">arrow_upward</span>
      </button>
      <button type="button" onClick={() => mover('baixo')} disabled={processando || posicao === irmaos.length - 1} className="text-on-surface-variant hover:text-primary p-1 rounded-full disabled:opacity-30" aria-label="Mover pra baixo">
        <span className="material-symbols-outlined text-lg">arrow_downward</span>
      </button>
      <button type="button" onClick={() => setAdicionandoFilho((v) => !v)} className="text-on-surface-variant hover:text-primary p-1 rounded-full" aria-label="Adicionar sub-tópico">
        <span className="material-symbols-outlined text-lg">add</span>
      </button>
      <button type="button" onClick={() => setEditando(true)} className="text-on-surface-variant hover:text-primary p-1 rounded-full" aria-label="Editar">
        <span className="material-symbols-outlined text-lg">edit</span>
      </button>
      <button type="button" onClick={duplicar} disabled={processando} className="text-on-surface-variant hover:text-primary p-1 rounded-full" aria-label="Duplicar">
        <span className="material-symbols-outlined text-lg">content_copy</span>
      </button>
      <button type="button" onClick={excluir} disabled={processando} className="text-on-surface-variant hover:text-error p-1 rounded-full" aria-label="Excluir">
        <span className="material-symbols-outlined text-lg">delete</span>
      </button>
    </div>
  );

  const filhosRender = !colapsado && no.filhos.length > 0 && (
    <div className={profundidade === 0 ? 'ml-5 mt-3 pl-5 border-l-2 border-surface-container-high space-y-2.5' : 'ml-4 mt-2 pl-4 border-l-2 border-surface-container-high space-y-2'}>
      {no.filhos.map((filho, i) => (
        <ConteudoNode key={filho.id} no={filho} cargoId={cargoId} profundidade={profundidade + 1} onChange={onChange} indiceRaiz={indiceRaiz} irmaos={no.filhos} posicao={i} />
      ))}
    </div>
  );

  const formEdicao = editando ? (
    <div className="flex-1 flex items-center gap-2">
      <input
        autoFocus
        value={textoEdicao}
        onChange={(e) => setTextoEdicao(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && salvarEdicao()}
        className="flex-1 px-3 py-1.5 rounded-lg bg-surface-container-high text-body-md focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <button type="button" onClick={salvarEdicao} disabled={processando} className="text-primary" aria-label="Salvar">
        <span className="material-symbols-outlined text-lg">check</span>
      </button>
      <button type="button" onClick={() => { setEditando(false); setTextoEdicao(no.texto); }} className="text-on-surface-variant" aria-label="Cancelar">
        <span className="material-symbols-outlined text-lg">close</span>
      </button>
    </div>
  ) : null;

  const formNovoFilho = adicionandoFilho && (
    <div className="flex items-center gap-2 mt-2 ml-9">
      <input
        autoFocus
        value={textoNovoFilho}
        onChange={(e) => setTextoNovoFilho(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && adicionarFilho()}
        placeholder="Novo sub-tópico"
        className="flex-1 px-3 py-1.5 rounded-lg bg-surface-container-high text-body-md focus:outline-none focus:ring-2 focus:ring-primary"
      />
      <button type="button" onClick={adicionarFilho} disabled={processando} className="text-primary" aria-label="Salvar">
        <span className="material-symbols-outlined text-lg">check</span>
      </button>
      <button type="button" onClick={() => { setAdicionandoFilho(false); setTextoNovoFilho(''); }} className="text-on-surface-variant" aria-label="Cancelar">
        <span className="material-symbols-outlined text-lg">close</span>
      </button>
    </div>
  );

  // Nível 0 (disciplina): vira um card próprio, com ícone quadrado.
  if (profundidade === 0) {
    const { bg, text } = getGoalColorClasses(GOAL_COLOR_PALETTE[indiceRaiz % GOAL_COLOR_PALETTE.length].key);
    return (
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/40 p-4">
        <div className="flex items-center justify-between group">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {no.filhos.length > 0 ? (
              <button type="button" onClick={() => setColapsado((c) => !c)} className="text-primary hover:bg-primary-container/30 p-1 rounded-full transition-colors shrink-0" aria-label={colapsado ? 'Expandir' : 'Recolher'}>
                <span className="material-symbols-outlined">{colapsado ? 'chevron_right' : 'expand_more'}</span>
              </button>
            ) : (
              <span className="w-8 inline-block shrink-0" />
            )}
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${bg}`}>
              <span className={`material-symbols-outlined ${text}`}>menu_book</span>
            </div>
            {editando ? formEdicao : <h2 className="font-headline font-bold text-lg truncate">{no.texto}</h2>}
            {!editando && extraCabecalho}
          </div>
          {!editando && acoes}
        </div>
        {formNovoFilho}
        {filhosRender}
      </div>
    );
  }

  // Níveis mais fundos: caixinha indentada com linha de conexão (border-l).
  return (
    <div>
      <div className={`bg-surface-container-low rounded-lg p-3 border border-surface-container-high flex items-center justify-between group`}>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {no.filhos.length > 0 ? (
            <button type="button" onClick={() => setColapsado((c) => !c)} className="text-secondary hover:bg-secondary-container/30 p-1 rounded-full transition-colors shrink-0" aria-label={colapsado ? 'Expandir' : 'Recolher'}>
              <span className="material-symbols-outlined text-lg">{colapsado ? 'chevron_right' : 'expand_more'}</span>
            </button>
          ) : (
            <span className="w-1.5 h-1.5 rounded-full bg-secondary-fixed-dim shrink-0 ml-1.5" />
          )}
          {editando ? formEdicao : <span className="truncate">{no.texto}</span>}
        </div>
        {!editando && acoes}
      </div>
      {formNovoFilho}
      {filhosRender}
    </div>
  );
}
