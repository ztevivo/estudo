import type { ElementType, ReactNode } from 'react';

/**
 * Mostra o enunciado, o texto de apoio ou uma alternativa de questão.
 * - Texto comum: mantém quebras de linha (whitespace-pre-wrap), como antes.
 * - Tabela em Markdown (linhas "| a | b |" com a linha "|---|---|") vira tabela.
 * - Imagem em Markdown "![descrição](https://...)" vira imagem (gráficos,
 *   fotos, mapas, figuras — 06/dez/2026). Só aceita endereço https.
 *   Também aceita imagem guardada no próprio site ("/estudo/provas/...", 08/dez/2026).
 * - **negrito** vira negrito (palavras "em destaque" das provas, 08/dez/2026).
 * - "[figura: descrição]" (figura que a IA descreveu mas ainda não foi
 *   enviada) aparece num quadro tracejado, para ninguém achar que sumiu.
 * - leitura: modo de resolver a questão — fonte Literata, texto justificado
 *   com hifenização em português e entrelinha confortável (06/dez/2026).
 */

export const CLASSE_LEITURA = 'font-leitura text-justify hyphens-auto leading-relaxed';

type Bloco = { tipo: 'texto'; conteudo: string } | { tipo: 'tabela'; linhas: string[][] };

const ehLinhaTabela = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const ehSeparador = (l: string) => /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(l);
const celulas = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** Imagem: ![alt](url) — Figura pendente: [figura: texto] */
const RE_MIDIA = /!\[([^\]]*)\]\(((?:https:\/\/|\/(?!\/))[^\s)]+)\)|\[figura:\s*([^\]]+)\]/gi;
const RE_NEGRITO = /\*\*([^*\n]+?)\*\*/g;
const temMidia = (t: string) =>
  /!\[[^\]]*\]\((?:https:\/\/|\/(?!\/))[^\s)]+\)|\[figura:\s*[^\]]+\]/i.test(t) || /\*\*[^*\n]+?\*\*/.test(t);

/** Quebra um trecho de texto comum em texto e <strong> (só pares **...** na mesma linha). */
function comNegrito(texto: string, chave: string): ReactNode[] {
  const out: ReactNode[] = [];
  let ultimo = 0;
  let n = 0;
  for (const m of Array.from(texto.matchAll(RE_NEGRITO))) {
    const ini = m.index ?? 0;
    if (ini > ultimo) out.push(texto.slice(ultimo, ini));
    out.push(<strong key={`${chave}-b${n++}`} className="font-bold">{m[1]}</strong>);
    ultimo = ini + m[0].length;
  }
  if (ultimo < texto.length) out.push(texto.slice(ultimo));
  return out;
}

function separarBlocos(texto: string): Bloco[] {
  const linhas = texto.split('\n');
  const blocos: Bloco[] = [];
  let buffer: string[] = [];
  let i = 0;
  const descarregar = () => {
    if (buffer.length) blocos.push({ tipo: 'texto', conteudo: buffer.join('\n') });
    buffer = [];
  };
  while (i < linhas.length) {
    if (ehLinhaTabela(linhas[i]) && i + 1 < linhas.length && ehSeparador(linhas[i + 1])) {
      descarregar();
      const tabela: string[][] = [celulas(linhas[i])];
      i += 2;
      while (i < linhas.length && ehLinhaTabela(linhas[i])) {
        tabela.push(celulas(linhas[i]));
        i++;
      }
      blocos.push({ tipo: 'tabela', linhas: tabela });
      continue;
    }
    buffer.push(linhas[i]);
    i++;
  }
  descarregar();
  return blocos;
}

/** Quebra um trecho de texto em pedaços de texto, imagens e figuras pendentes. */
function comMidia(texto: string, chave: string): ReactNode[] {
  const out: ReactNode[] = [];
  let ultimo = 0;
  let n = 0;
  for (const m of Array.from(texto.matchAll(RE_MIDIA))) {
    const ini = m.index ?? 0;
    if (ini > ultimo) out.push(...comNegrito(texto.slice(ultimo, ini), `${chave}-t${n++}`));
    if (m[2]) {
      out.push(
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${chave}-i${n++}`}
          src={m[2]}
          alt={m[1] || 'Imagem da questão'}
          loading="lazy"
          className="block max-w-full h-auto max-h-[480px] my-3 rounded-lg border border-outline-variant bg-white"
        />,
      );
    } else {
      out.push(
        <span
          key={`${chave}-f${n++}`}
          className="flex items-start gap-2 my-3 p-3 rounded-lg border-2 border-dashed border-outline-variant text-sm font-normal not-italic text-on-surface-variant"
        >
          <span className="material-symbols-outlined text-base">image</span>
          <span>Figura da prova (imagem ainda não enviada): {m[3]}</span>
        </span>,
      );
    }
    ultimo = ini + m[0].length;
  }
  if (ultimo < texto.length) out.push(...comNegrito(texto.slice(ultimo), `${chave}-t${n++}`));
  return out;
}

export default function TextoQuestao({
  texto,
  className = '',
  as: Tag = 'div',
  leitura = false,
}: {
  texto: string | null | undefined;
  className?: string;
  as?: ElementType;
  leitura?: boolean;
}) {
  if (!texto) return null;
  if (leitura) className = `${CLASSE_LEITURA} ${className}`;
  const blocos = separarBlocos(texto);
  const temTabela = blocos.some((b) => b.tipo === 'tabela');
  // Sem tabela, imagem nem negrito: igual ao comportamento antigo
  if (!temTabela && !temMidia(texto)) {
    return <Tag className={`whitespace-pre-wrap ${className}`}>{texto}</Tag>;
  }
  // Dentro de <span> (alternativas em botões/frases) os blocos também são span
  const Bloco: ElementType = Tag === 'span' ? 'span' : 'div';
  return (
    <Tag className={className}>
      {blocos.map((b, idx) =>
        b.tipo === 'texto' ? (
          b.conteudo.trim() ? (
            <Bloco key={idx} className="block whitespace-pre-wrap">
              {comMidia(b.conteudo.replace(/^\n+|\n+$/g, ''), String(idx))}
            </Bloco>
          ) : null
        ) : (
          <Bloco key={idx} className="block my-3 overflow-x-auto">
            <table className="text-sm font-normal not-italic border-collapse min-w-full">
              <thead>
                <tr>
                  {b.linhas[0].map((c, j) => (
                    <th key={j} className="border border-outline-variant bg-surface-container px-3 py-1.5 text-left font-semibold">{comMidia(c, `${idx}-h${j}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.linhas.slice(1).map((linha, r) => (
                  <tr key={r}>
                    {linha.map((c, j) => (
                      <td key={j} className="border border-outline-variant px-3 py-1.5">{comMidia(c, `${idx}-${r}-${j}`)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Bloco>
        ),
      )}
    </Tag>
  );
}
