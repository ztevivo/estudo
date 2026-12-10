'use client';

import { useRef, useState, type ClipboardEvent } from 'react';
import { uploadImage } from '@/lib/supabase/storage';
import TextoQuestao from './TextoQuestao';

/**
 * Campo de texto de questão com suporte a imagem (06/dez/2026): gráficos,
 * fotos, mapas, figuras e tabelas em imagem que algumas bancas usam.
 * - Botão "Inserir imagem" ou Ctrl+V de um print: a imagem vai para o
 *   Storage (bucket goal-images, pasta questoes/) e entra no texto, na
 *   posição do cursor, como "![descrição](https://...)".
 * - Quando o texto tem imagem, tabela ou "[figura: ...]", mostra a prévia
 *   de como fica na hora de resolver.
 */

const LIMITE_MB = 5;

export function marcacaoImagem(url: string, descricao = 'figura') {
  return `![${descricao.replace(/[[\]]/g, '')}](${url})`;
}

export async function enviarImagemQuestao(arquivo: File): Promise<string> {
  if (!arquivo.type.startsWith('image/')) throw new Error('O arquivo precisa ser uma imagem (PNG, JPG, GIF, WEBP ou SVG).');
  if (arquivo.size > LIMITE_MB * 1024 * 1024) throw new Error(`A imagem passa de ${LIMITE_MB} MB. Reduza o tamanho e tente de novo.`);
  return uploadImage(arquivo, 'questoes');
}

export default function TextareaComImagem({
  value,
  onChange,
  rows = 4,
  placeholder,
  className = '',
  disabled = false,
  semPrevia = false,
  descricaoPadrao = 'figura',
}: {
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  semPrevia?: boolean;
  descricaoPadrao?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const inputArquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function inserir(arquivo: File) {
    setErro(null);
    setEnviando(true);
    try {
      const url = await enviarImagemQuestao(arquivo);
      const md = marcacaoImagem(url, descricaoPadrao);
      const el = ref.current;
      const ini = el?.selectionStart ?? value.length;
      const fim = el?.selectionEnd ?? value.length;
      const antes = value.slice(0, ini);
      const depois = value.slice(fim);
      const sepA = antes && !antes.endsWith('\n') ? '\n' : '';
      const sepD = depois && !depois.startsWith('\n') ? '\n' : '';
      onChange(`${antes}${sepA}${md}${sepD}${depois}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui enviar a imagem.');
    } finally {
      setEnviando(false);
    }
  }

  function aoColar(e: ClipboardEvent<HTMLTextAreaElement>) {
    const arquivo = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
    if (arquivo) {
      e.preventDefault();
      void inserir(arquivo);
    }
  }

  const mostrarPrevia = !semPrevia && /!\[[^\]]*\]\((?:https:\/\/|\/(?!\/))|\[figura:|\*\*[^*\n]+?\*\*|^\s*\|.*\|\s*$/im.test(value);

  return (
    <div className="flex flex-col gap-1.5">
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPaste={aoColar}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        className={className}
      />
      {!disabled && (
        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => inputArquivo.current?.click()}
            disabled={enviando}
            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-sm">{enviando ? 'hourglass_top' : 'add_photo_alternate'}</span>
            {enviando ? 'Enviando imagem...' : 'Inserir imagem'}
          </button>
          <span className="text-[11px] text-outline">ou cole um print (Ctrl+V) — gráficos, fotos, mapas, figuras</span>
          <input
            ref={inputArquivo}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void inserir(f);
            }}
          />
        </div>
      )}
      {erro && <p className="text-error text-xs">{erro}</p>}
      {mostrarPrevia && (
        <div className="rounded-lg border border-outline-variant/60 bg-surface-container-lowest p-3">
          <p className="text-[11px] uppercase font-bold text-outline mb-1">Prévia</p>
          <TextoQuestao texto={value} className="text-sm" />
        </div>
      )}
    </div>
  );
}
