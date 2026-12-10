'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface InfoTooltipProps {
  /** Texto explicativo mostrado no popover. */
  texto: string;
  /** Tamanho do ícone em px. */
  size?: number;
  /** Cor do ícone (herda do texto ao redor por padrão). */
  color?: string;
  /** Mantido só por compatibilidade com quem já chama o componente —
   *  não é mais usado pra decidir o lado, a posição agora é sempre
   *  calculada de verdade contra a tela (ver calcularPosicao). */
  align?: 'left' | 'right';
  className?: string;
}

const LARGURA_POPOVER = 260;
const MARGEM_TELA = 12;

/**
 * Ícone "ⓘ" pequeno que, ao ser clicado/tocado, abre um popover curto
 * explicando o que aquele campo/rótulo significa. Pensado pra funcionar
 * igual em qualquer módulo do app (Estudo e configurações) — não depende do conjunto de ícones específico de cada um,
 * é só SVG inline.
 *
 * O popover é renderizado num portal (direto em document.body) com
 * `position: fixed`, e a posição é calculada de verdade a partir da
 * posição real do ícone na tela (getBoundingClientRect), travada pra
 * nunca passar da borda da viewport — diferente da primeira versão,
 * que usava `left/right: 0` relativo ao próprio ícone, e por isso
 * "vazava" pra longe quando o ícone estava perto da borda da tela
 * (ex: última aba de uma lista).
 *
 * Uso: no computador (mouse de verdade), passar o cursor por cima já
 * abre — clicar fora fecha. No celular (só toque, sem hover), funciona
 * por toque: tocar abre/fecha. A detecção é automática via
 * `matchMedia('(hover: hover)')`, ninguém precisa escolher.
 */
export function InfoTooltip({ texto, size = 15, color = 'currentColor', className = '' }: InfoTooltipProps) {
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  // Detecta se o aparelho tem hover de verdade (mouse) ou só toque —
  // em vez de escolher um comportamento fixo, PC usa hover, celular usa
  // toque, automaticamente. `null` até o primeiro render no client pra
  // não divergir da versão renderizada no servidor.
  const [temHover, setTemHover] = useState<boolean | null>(null);

  useEffect(() => {
    setTemHover(window.matchMedia('(hover: hover) and (pointer: fine)').matches);
  }, []);

  useEffect(() => {
    if (!aberto) return;

    function fecharSeClicouFora(e: MouseEvent) {
      const alvo = e.target as Node;
      if (btnRef.current?.contains(alvo)) return;
      if (popoverRef.current?.contains(alvo)) return;
      setAberto(false);
    }
    function fechar() {
      setAberto(false);
    }

    document.addEventListener('mousedown', fecharSeClicouFora);
    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);
    return () => {
      document.removeEventListener('mousedown', fecharSeClicouFora);
      window.removeEventListener('scroll', fechar, true);
      window.removeEventListener('resize', fechar);
    };
  }, [aberto]);

  function calcularPosicao() {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();

    let left = rect.left;
    left = Math.min(left, window.innerWidth - LARGURA_POPOVER - MARGEM_TELA);
    left = Math.max(left, MARGEM_TELA);

    const top = rect.bottom + 6;

    setPos({ top, left });
  }

  function abrir() {
    calcularPosicao();
    setAberto(true);
  }

  function alternar(e: React.MouseEvent) {
    // Sempre bloqueia a propagação — protege contra qualquer elemento
    // clicável ao redor (ex: um card inteiro que navega ao clicar),
    // independente de estar em modo hover ou toque.
    e.preventDefault();
    e.stopPropagation();
    if (temHover) return; // no modo hover, quem abre/fecha é o mouseEnter/Leave
    if (!aberto) calcularPosicao();
    setAberto((v) => !v);
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={alternar}
        onMouseEnter={() => temHover && abrir()}
        onMouseLeave={() => temHover && setAberto(false)}
        aria-label="Mais informações"
        aria-expanded={aberto}
        className={`inline-flex items-center justify-center opacity-60 hover:opacity-100 transition-opacity ${className}`}
        style={{ width: size + 6, height: size + 6, marginLeft: 2 }}
      >
        <svg width={size} height={size} viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="10" cy="10" r="9" stroke={color} strokeWidth="1.5" />
          <circle cx="10" cy="6" r="1" fill={color} />
          <path d="M10 9.5V14.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>

      {aberto && pos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popoverRef}
              className="fixed z-[100] rounded-xl p-3.5 shadow-lg bg-surface-container-lowest border border-outline-variant/40"
              style={{
                top: pos.top,
                left: pos.left,
                width: LARGURA_POPOVER,
                maxWidth: `calc(100vw - ${MARGEM_TELA * 2}px)`,
                fontSize: 13,
                lineHeight: 1.5,
                color: '#4f4448',
              }}
              onClick={(e) => e.stopPropagation()}
              onMouseEnter={() => temHover && setAberto(true)}
              onMouseLeave={() => temHover && setAberto(false)}
            >
              {texto}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
