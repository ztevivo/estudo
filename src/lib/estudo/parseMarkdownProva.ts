// Parser do formato de markdown esperado pra importação de provas —
// desenhado em cima de um PDF real (uma prova objetiva da FCC) pra ficar o
// mais próximo possível da estrutura natural da prova, minimizando o
// trabalho de "tradução" de quem for converter o PDF em markdown.
//
// FORMATO ESPERADO:
//
//   ## Nome da Disciplina
//
//   [TEXTO DE APOIO]
//   Texto/trecho que serve de base pra um GRUPO de questões seguintes —
//   vale pra todas as questões até o próximo [TEXTO DE APOIO] ou a
//   próxima disciplina (##). Opcional.
//   [/TEXTO DE APOIO]
//
//   1. Enunciado da questão (pode ter mais de uma linha)
//   (A) texto da alternativa A
//   (B) texto da alternativa B
//   (C) texto da alternativa C
//   (D) texto da alternativa D
//   (E) texto da alternativa E
//   [TOPICO: Disciplina > Tópico > Subtópico]
//
//   2. Próxima questão...
//   (A) ...
//
// Prefixar uma alternativa com `*` (ex: `*(C) texto`) marca ela como
// gabarito correto — opcional, só usa se você já souber a resposta.
//
// A tag [TOPICO: caminho completo] logo após as alternativas é
// OPCIONAL e serve pra identificar automaticamente o tópico/subtópico
// do conteúdo programático (não só a disciplina) — pedido por
// o dono em 31/ago/2026. O caminho usa " > " entre os níveis, igual
// aparece na árvore do cargo. Pensado pra ser preenchido por uma IA
// externa (ex: Gemini) que já recebeu a árvore de conteúdo como
// contexto — se o texto não bater exatamente com nenhum item da
// árvore na hora de importar, a questão cai de volta no
// comportamento antigo (só vincula pela disciplina do ##).

// FORMATO COM MARCADOR (05/dez/2026, prova IDCAP/SEAD-AP): provas com
// "Coluna 1: 1. ...", listas numeradas ou afirmativas dentro do enunciado
// faziam a linha "1. Mantém o sentido..." virar uma questão NOVA. Se o
// texto tiver pelo menos uma linha "### Questão N" (ou só "Questão N"),
// SÓ essas linhas abrem questão; o enunciado começa na linha seguinte e
// linhas "1. ..." passam a ser texto normal. Nesse modo as alternativas
// também podem vir como "A) texto" (como a prova imprime), além de "(A)".
// Sem nenhuma linha "Questão N", vale o formato antigo ("N. enunciado").
// O modelo completo (exemplos e regras para a IA) fica em
// src/lib/estudo/modeloMarkdownProva.ts.

export interface QuestaoParseada {
  numero: number;
  disciplina: string | null;
  textoApoio: string | null;
  enunciado: string;
  alternativas: { letra: string; texto: string; correta: boolean }[];
  /** Caminho completo da árvore de conteúdo programático (ex: "Língua
   *  Portuguesa > Concordância > Concordância Verbal"), classificado
   *  externamente (Gemini ou outro) via tag opcional [TOPICO: ...] —
   *  pedido em 31/ago/2026, pra identificar tópico e
   *  subtópico automaticamente na importação, não só a disciplina. */
  topicoCaminho: string | null;
}

export function parseMarkdownProva(markdown: string): QuestaoParseada[] {
  const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
  const reMarcador = /^\s*(?:#{1,4}\s*)?\**\s*Quest[aã]o\s+(\d+)\s*\**\s*:?\s*$/i;
  const modoMarcador = linhas.some((l) => reMarcador.test(l));

  const questoes: QuestaoParseada[] = [];
  let disciplinaAtual: string | null = null;
  let textoApoioAtual: string | null = null;

  type Estado = 'fora' | 'texto_apoio' | 'enunciado' | 'alternativa';
  let estado: Estado = 'fora';
  let bufferTextoApoio: string[] = [];
  let questaoAtual: QuestaoParseada | null = null;
  let alternativaAtual: { letra: string; texto: string; correta: boolean } | null = null;
  let paragrafo = false;

  function fecharAlternativa() {
    if (alternativaAtual && questaoAtual) {
      alternativaAtual.texto = alternativaAtual.texto.trim();
      questaoAtual.alternativas.push(alternativaAtual);
    }
    alternativaAtual = null;
  }

  function fecharQuestao() {
    fecharAlternativa();
    if (questaoAtual) {
      questaoAtual.enunciado = questaoAtual.enunciado.trim();
      questoes.push(questaoAtual);
    }
    questaoAtual = null;
  }

  for (const linhaOriginal of linhas) {
    const linha = linhaOriginal.trimEnd();
    const disciplinaMatch = linha.match(/^##\s+(.+)$/);
    const textoApoioInicio = linha.match(/^\[TEXTO DE APOIO\]\s*$/i);
    const textoApoioFim = linha.match(/^\[\/TEXTO DE APOIO\]\s*$/i);
    const marcador = modoMarcador ? linha.match(reMarcador) : null;
    const questaoMatch = modoMarcador
      ? (marcador ? ([linha, marcador[1], ''] as unknown as RegExpMatchArray) : null)
      : linha.match(/^\s*(\d+)\.\s+(.*)$/);
    const alternativaMatch = modoMarcador
      ? linha.match(/^\s*(\*?)\s*\(?([A-E])\)(?:\s+(.*))?$/)
      : linha.match(/^\s*(\*?)\(([A-Ea-e])\)\s+(.*)$/);
    const topicoMatch = linha.match(/^\[TOPICO:\s*(.+)\]\s*$/i);

    if (topicoMatch && questaoAtual) {
      fecharAlternativa();
      questaoAtual.topicoCaminho = topicoMatch[1].trim();
      // 08/dez/2026: a tag pode vir logo depois de "Questão N" (antes do
      // enunciado) — nesse caso o enunciado continua sendo lido. Antes,
      // o estado virava 'fora' e o enunciado inteiro se perdia.
      if (estado !== 'enunciado') estado = 'fora';
      continue;
    }

    if (disciplinaMatch) {
      fecharQuestao();
      disciplinaAtual = disciplinaMatch[1].trim();
      textoApoioAtual = null; // disciplina nova zera o texto de apoio em uso
      estado = 'fora';
      continue;
    }

    if (textoApoioInicio) {
      fecharQuestao();
      bufferTextoApoio = [];
      estado = 'texto_apoio';
      continue;
    }

    if (textoApoioFim) {
      textoApoioAtual = bufferTextoApoio.join('\n').trim() || null;
      estado = 'fora';
      continue;
    }

    if (estado === 'texto_apoio') {
      bufferTextoApoio.push(linhaOriginal);
      continue;
    }

    if (questaoMatch) {
      fecharQuestao();
      paragrafo = false;
      questaoAtual = {
        numero: parseInt(questaoMatch[1], 10),
        disciplina: disciplinaAtual,
        textoApoio: textoApoioAtual,
        enunciado: questaoMatch[2],
        alternativas: [],
        topicoCaminho: null,
      };
      estado = 'enunciado';
      continue;
    }

    if (alternativaMatch && questaoAtual) {
      fecharAlternativa();
      alternativaAtual = {
        letra: alternativaMatch[2].toUpperCase(),
        texto: alternativaMatch[3] || '',
        correta: alternativaMatch[1] === '*',
      };
      estado = 'alternativa';
      continue;
    }

    if (!linha.trim()) {
      // Linha em branco não fecha nada; no enunciado vira separação de parágrafo
      // (afirmativas I, II, III e itens de coluna ficam legíveis na tela).
      if (estado === 'enunciado' && questaoAtual?.enunciado) paragrafo = true;
      continue;
    }

    // Linha de continuação — soma no que estiver aberto no momento.
    if (estado === 'alternativa' && alternativaAtual) {
      alternativaAtual.texto += ' ' + linha.trim();
    } else if (estado === 'enunciado' && questaoAtual) {
      questaoAtual.enunciado += (questaoAtual.enunciado ? (paragrafo ? '\n\n' : '\n') : '') + linha;
      paragrafo = false;
    }
  }
  fecharQuestao();

  return questoes;
}

// Formato esperado: "1:C" ou "1-C" ou "1 C", uma entrada por linha ou
// separadas por espaço/vírgula. Serve pra aplicar o gabarito depois,
// separado da importação das questões (o PDF da prova não vem com
// gabarito — isso costuma sair num documento à parte).
export function parseGabaritoTexto(texto: string): Map<number, string> {
  const mapa = new Map<number, string>();
  // 08/dez/2026: aceita também "3 B", "3.B" e "3)B" — antes só ":" e "-",
  // e o "1 C" que o comentário acima promete era ignorado em silêncio.
  const pares = texto.match(/(\d+)\s*[-:.)]?\s*([A-Ea-e])(?![A-Za-zÀ-ú])/g) || [];
  for (const par of pares) {
    const m = par.match(/(\d+)\s*[-:.)]?\s*([A-Ea-e])/);
    if (m) mapa.set(parseInt(m[1], 10), m[2].toUpperCase());
  }
  return mapa;
}
