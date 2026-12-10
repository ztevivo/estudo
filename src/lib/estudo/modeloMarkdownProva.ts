// Modelo de Markdown para importar provas (05/dez/2026, depois da prova
// IDCAP/SEAD-AP). Fonte única usada pela rota de conversão por IA
// (api/estudo/converter-prova), pelo exemplo da tela de importação e pelo
// prompt para copiar e colar no Gemini. Lido por parseMarkdownProva.ts no
// "modo marcador": só "### Questão N" abre questão, então listas "1.",
// afirmativas "I.", colunas e tabelas dentro do enunciado não quebram nada.

export const MODELO_MARKDOWN = `## Nome da Disciplina

[TEXTO DE APOIO]
Texto-base compartilhado por VÁRIAS questões seguintes (vale até o próximo [TEXTO DE APOIO] ou a próxima disciplina ##). Opcional.
[/TEXTO DE APOIO]

### Questão 1
Enunciado simples, transcrito na íntegra (pode ter vários parágrafos, separados por linha em branco).
A) texto da alternativa A
*B) texto da alternativa B (o * marca a correta)
C) texto da alternativa C
D) texto da alternativa D
E) texto da alternativa E
[TOPICO: Disciplina > Tópico > Subtópico]

### Questão 2
Enunciado com afirmativas. Analise as afirmativas a seguir:

I. Primeira afirmativa.

II. Segunda afirmativa.

III. Terceira afirmativa.

Está correto o que se afirma em:
A) I, apenas.
*B) I e III, apenas.
C) III, apenas.
D) I, II e III.
E) II e III, apenas.

### Questão 3
Enunciado de associação. Associe a Coluna I à Coluna II:

Coluna I

1) Primeiro item.

2) Segundo item.

Coluna II

(__) Característica de um dos itens.

(__) Característica do outro item.

Assinale a alternativa que apresenta a associação correta, de cima para baixo:
*A) 2, 1.
B) 1, 2.
C) 1, 1.
D) 2, 2.
E) Nenhuma das anteriores.

### Questão 4
Registre V para as verdadeiras e F para as falsas:

(__) Primeira afirmativa.

(__) Segunda afirmativa.

Após análise, assinale a sequência correta, de cima para baixo:
A) V, V.
*B) V, F.
C) F, V.
D) F, F.
E) Nenhuma das anteriores.

### Questão 5
Enunciado com tabela:

| Indicador | 2019 | 2020 |
|---|---|---|
| IDHM | 0,737 | 0,724 |

Com base na tabela, assinale a alternativa correta.
A) ...
B) ...
*C) ...
D) ...
E) ...

### Questão 6
Analise as asserções a seguir e a relação proposta entre elas.

I. Primeira asserção.

PORQUE

II. Segunda asserção.

A respeito dessas asserções, assinale a alternativa correta:
A) ...
B) ...
C) ...
*D) ...
E) ...

### Questão 7
Observe o gráfico abaixo.

[figura: gráfico de barras com a população de um estado em 2000, 2010 e 2022]

Com base no gráfico, assinale a alternativa correta.
A) A população caiu entre 2010 e 2022.
*B) A população cresceu em todo o período.
C) ...
D) ...
E) ...

### Questão 8
Enunciado com lacuna: a etapa chamada _______________ melhora o código sem mudar o comportamento.

Assinale a alternativa que preenche corretamente a lacuna:
A) homologação
*B) refatoração
C) regressão
D) integração
E) implantação`;

export const REGRAS_MODELO = [
  'Cada questão começa com uma linha "### Questão N" (N = número ORIGINAL da prova); o enunciado vem na linha seguinte.',
  'Transcreva enunciado e alternativas na íntegra, sem resumir, corrigir ou reescrever.',
  'Alternativas: uma por linha, no formato "A) texto". Marque a correta com * antes da letra ("*C) texto"). Nunca marque duas.',
  'Afirmativas romanas (I., II., III.), itens de coluna ("1) item"), lacunas ("_____"), V/F ("(__) afirmativa") e "PORQUE" das asserções ficam DENTRO do enunciado, cada item em seu próprio parágrafo (linha em branco entre eles).',
  'Ordenação ("Considere as etapas listadas abaixo") também fica no enunciado, com cada item como "(1) texto".',
  'Tabelas viram tabela Markdown (| col | col |, com a linha |---|---| depois do cabeçalho).',
  'Figuras, gráficos, fotos, mapas ou charges: no lugar exato da imagem escreva "[figura: descrição detalhada, com todos os números, rótulos e legendas]". Se a alternativa for uma imagem, escreva "A) [figura: ...]". Gráfico ou tabela que dá para transcrever em números vira tabela Markdown. Nunca invente endereço de imagem (nada de ![...](link)). Depois, no sistema, a figura é trocada pela imagem real (botão Enviar imagem na prévia).',
  'Palavras em negrito ou destacadas na prova (ex.: a palavra que a questão pede para analisar) ficam entre **dois asteriscos**. Não use itálico nem citação com ">".',
  'Ignore cabeçalho, rodapé, número de página, "Rascunho" e avisos da banca (ex.: "2026 © BANCA"). Se uma frase foi cortada pela troca de página, junte as partes.',
  'Cada disciplina vira um "## Nome da Disciplina". Texto-base de várias questões vai entre [TEXTO DE APOIO] e [/TEXTO DE APOIO], antes da primeira questão do grupo.',
  'Questões anuladas: mantenha a questão e não marque nenhuma alternativa.',
  'Certo/Errado (Cebraspe): cada item é uma questão "### Questão N" com as alternativas "C) Certo" e "E) Errado", marcando a correta com *.',
  'Discursiva: "### Questão N" com o enunciado e sem alternativas.',
];

/** Remove a alternativa E do modelo (concursos com só A–D). */
export function modeloPorFormato(soQuatro: boolean): string {
  if (!soQuatro) return MODELO_MARKDOWN;
  return MODELO_MARKDOWN.split('\n')
    .filter((l) => !/^\*?E\)\s/.test(l))
    .join('\n');
}

/** Regra extra sobre o gabarito, conforme de onde ele vem. */
export const REGRA_GABARITO =
  'Se houver gabarito (arquivo separado ou tabela "GABARITO PRELIMINAR"/"GABARITO DEFINITIVO" na própria prova), marque com * a alternativa correta de cada questão. Prefira o definitivo ao preliminar. Sem gabarito, não marque nada — nunca adivinhe.';

/** Prompt completo para colar no Gemini (ou outra IA) junto com o PDF. */
export function promptParaIAExterna(opcoes: { soQuatro: boolean; topicos?: string[] }): string {
  const { soQuatro, topicos = [] } = opcoes;
  const regras = [...REGRAS_MODELO, REGRA_GABARITO];
  if (soQuatro) regras.push('Esta prova tem SOMENTE 4 alternativas por questão: A), B), C) e D). Nunca crie E).');
  if (topicos.length) {
    regras.push('Depois das alternativas, se a questão bater claramente com um dos tópicos abaixo, acrescente "[TOPICO: caminho completo]" copiando exatamente um deles. Na dúvida, não coloque.');
  }
  let texto = `Converta a prova de concurso em anexo para Markdown, seguindo EXATAMENTE este modelo:

${modeloPorFormato(soQuatro)}

Regras:
${regras.map((r) => `- ${r}`).join('\n')}`;
  if (topicos.length) texto += `\n\nTópicos disponíveis:\n${topicos.map((t) => `- ${t}`).join('\n')}`;
  texto += '\n\nDevolva SOMENTE o Markdown final, sem comentários antes ou depois e sem bloco de código.';
  return texto;
}
