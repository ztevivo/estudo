'use client';

import { useState } from 'react';
import { normalizarNomeBloco } from '@/lib/supabase/estudo-grupos';

const SEM_BLOCO = '__sem__';
const OUTRO = '__outro__';

/** Seletor do Bloco da disciplina ("Conhecimentos Básicos",
 *  "Conhecimentos Específicos", blocos já usados no cargo, "Sem bloco"
 *  ou texto livre) — pedido em 02/out/2026. */
export function SeletorBlocoDisciplina({
  valor,
  opcoes,
  onMudar,
  desabilitado,
}: {
  valor: string | null | undefined;
  opcoes: string[];
  onMudar: (novo: string | null) => void | Promise<void>;
  desabilitado?: boolean;
}) {
  const [digitando, setDigitando] = useState(false);
  const [texto, setTexto] = useState('');

  const atual = valor?.trim() || null;
  const opcaoAtual = atual ? opcoes.find((o) => normalizarNomeBloco(o) === normalizarNomeBloco(atual)) ?? atual : null;
  const lista = opcaoAtual && !opcoes.includes(opcaoAtual) ? [...opcoes, opcaoAtual] : opcoes;

  function confirmarTexto() {
    const t = texto.trim();
    setDigitando(false);
    setTexto('');
    if (t && t !== atual) onMudar(t);
  }

  if (digitando) {
    return (
      <div className="flex items-center gap-1 shrink-0">
        <input
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') confirmarTexto();
            if (e.key === 'Escape') { setDigitando(false); setTexto(''); }
          }}
          placeholder="Nome do bloco"
          className="w-40 px-2 py-1 rounded-lg bg-surface-container-high text-xs focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" onClick={confirmarTexto} className="text-primary" aria-label="Salvar bloco">
          <span className="material-symbols-outlined text-base">check</span>
        </button>
        <button type="button" onClick={() => { setDigitando(false); setTexto(''); }} className="text-on-surface-variant" aria-label="Cancelar">
          <span className="material-symbols-outlined text-base">close</span>
        </button>
      </div>
    );
  }

  return (
    <select
      value={opcaoAtual ?? SEM_BLOCO}
      disabled={desabilitado}
      onChange={(e) => {
        const v = e.target.value;
        if (v === OUTRO) { setDigitando(true); return; }
        onMudar(v === SEM_BLOCO ? null : v);
      }}
      title="Bloco da disciplina — a regra de aprovação com o mesmo nome marca essa disciplina sozinha"
      className={`shrink-0 max-w-[11rem] text-xs font-bold rounded-full px-2.5 py-1 border-none focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer disabled:opacity-50 ${
        opcaoAtual ? 'bg-secondary-container/60 text-on-secondary-container' : 'bg-surface-container text-outline'
      }`}
    >
      {lista.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
      <option value={SEM_BLOCO}>Sem bloco</option>
      <option value={OUTRO}>Outro…</option>
    </select>
  );
}
