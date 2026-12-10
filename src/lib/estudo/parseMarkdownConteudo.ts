// Parser do formato de markdown pra importação em lote do Conteúdo
// Programático — pedido em 14/set/2026: "não fiz o cadastro
// dos subitens, são vários e é muito cansativo... podemos fazer aqui um
// sistema de importação igual nas questões". Vai fazer a conversão
// PDF→Markdown por fora (Gemini manual), não usa a automação nova do
// Banco de Questões.
//
// FORMATO ESPERADO:
//
//   ## Língua Portuguesa
//   ### Interpretação de texto
//   ### Ortografia
//   #### Acentuação gráfica
//   #### Crase
//   ## Direito Constitucional
//   ### Direitos e Garantias Fundamentais
//   #### Direitos individuais
//   #### Direitos coletivos
//   ### Organização do Estado
//
// Cada linha começa com um ou mais "#" — a QUANTIDADE de # define o nível
// de aninhamento (## é o nível mais alto, disciplina; cada # a mais é um
// nível mais fundo, sem limite de profundidade). O item pertence ao
// último item visto com um nível a menos (## sozinho no topo não tem
// pai). Linhas sem "#" no início são ignoradas (permite colar texto
// solto por engano sem quebrar o resto).
//
// BLOCO (02/out/2026): linha com UM único "#" é cabeçalho de bloco —
// "# Conhecimentos Básicos" define o grupo das disciplinas "##" que vêm
// a seguir, até o próximo "#". A regra de aprovação com o mesmo nome
// marca essas disciplinas sozinha.
//
//   # Conhecimentos Básicos
//   ## Língua Portuguesa
//   ### Interpretação de texto
//   # Conhecimentos Específicos
//   ## Direito Constitucional

export interface ItemConteudoImportado {
  texto: string;
  nivel: number; // 2 = topo (disciplina), 3 = filho direto, etc.
  ordem: number; // ordem de aparição dentro do mesmo pai
  /** Bloco ("# ...") vigente quando o item apareceu. Null = sem bloco. */
  grupo: string | null;
}

export function parseMarkdownConteudo(markdown: string): ItemConteudoImportado[] {
  const linhas = markdown.split('\n');
  const itens: ItemConteudoImportado[] = [];
  const ordemPorNivel = new Map<number, number>();
  let grupoAtual: string | null = null;

  for (const linhaBruta of linhas) {
    const linha = linhaBruta.trim();
    const matchBloco = linha.match(/^#\s+(.+)$/);
    if (matchBloco) {
      grupoAtual = matchBloco[1].trim() || null;
      continue;
    }
    const match = linha.match(/^(#{2,})\s+(.+)$/);
    if (!match) continue;

    const nivel = match[1].length;
    const texto = match[2].trim();
    if (!texto) continue;

    const ordem = (ordemPorNivel.get(nivel) || 0) + 1;
    ordemPorNivel.set(nivel, ordem);
    // Zera a contagem de ordem dos níveis mais profundos — um novo item
    // nesse nível significa que qualquer filho anterior já não é mais
    // filho do item corrente.
    for (const n of Array.from(ordemPorNivel.keys())) {
      if (n > nivel) ordemPorNivel.delete(n);
    }

    itens.push({ texto, nivel, ordem, grupo: grupoAtual });
  }

  return itens;
}
