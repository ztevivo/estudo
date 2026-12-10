/** Gravação da importação de REGRAS DA PROVA por Markdown (02/out/2026).
 *  O parse é puro (src/lib/estudo/parseMarkdownRegrasProva.ts); aqui só
 *  casa as disciplinas do cargo e grava tudo usando as funções que já
 *  existem em estudo.ts (todas gravam sem .select() — BUG_RLS_RETURNING). */

import {
  updateFase, getRegrasAprovacao, createRegraAprovacao, deleteRegraAprovacao,
  getConteudoProgramatico, createConteudoItem, updateConteudoItem,
  getDiscursivaConfig, salvarDiscursivaConfig,
  getZeradoresDiscursiva, createZeradorDiscursiva, deleteZeradorDiscursiva,
  getCriteriosAvaliacao, createCriterioAvaliacao, deleteCriterioAvaliacao,
  getCronogramaTemas, salvarCronogramaTemas,
  getItensDiscursiva, createItemDiscursiva, updateItemDiscursiva,
  getGuiaDiscursiva, createGuiaDiscursiva, deleteGuiaDiscursiva,
} from './estudo';
import type { UpdateFaseInput, SalvarDiscursivaConfigInput, ConteudoItem, ModalidadeDiscursiva, CreateItemDiscursivaInput } from '@/types/estudo';
import {
  casarDisciplinasDaRegra, normalizarTexto,
  type RegrasProvaImportadas, type DisciplinaParaCasar,
} from '@/lib/estudo/parseMarkdownRegrasProva';

export type OpcoesImportacaoProva = {
  /** substituir = apaga as regras atuais da fase (e, se o MD tiver
   *  discursiva, os critérios/zeradores atuais) antes de gravar. */
  modoRegras: 'substituir' | 'adicionar';
  criarDisciplinasFaltantes: boolean;
};

export type ResultadoImportacaoProva = {
  faseAtualizada: boolean;
  regrasRemovidas: number;
  regrasCriadas: number;
  disciplinasCriadas: string[];
  disciplinasNaoEncontradas: string[];
  /** eixos = nº de eixos em temas_edital após gravar (0 = não mexeu);
   *  guia = itens do guia criados; item = 1 se criou/atualizou o item. */
  discursiva: { criterios: number; zeradores: number; eixos: number; guia: number; item: number } | null;
};

const MODALIDADE_TITULO: Record<ModalidadeDiscursiva, string> = {
  redacao: 'Redação', questao_discursiva: 'Questão discursiva', caso_concreto: 'Caso concreto', peca: 'Peça', estudo_caso: 'Estudo de caso',
};

/** Disciplinas = itens de 1º nível do conteúdo programático do cargo. */
export async function getDisciplinasDoCargo(cargoId: string): Promise<ConteudoItem[]> {
  const itens = await getConteudoProgramatico(cargoId);
  return itens.filter((i) => !i.parent_id);
}

export async function aplicarImportacaoProva(
  faseId: string,
  cargoId: string,
  parsed: RegrasProvaImportadas,
  opcoes: OpcoesImportacaoProva,
): Promise<ResultadoImportacaoProva> {
  const resultado: ResultadoImportacaoProva = {
    faseAtualizada: false, regrasRemovidas: 0, regrasCriadas: 0, disciplinasCriadas: [], disciplinasNaoEncontradas: [], discursiva: null,
  };

  // ---------- 1. Disciplinas: casa e cria as faltantes ----------
  const disciplinas: ConteudoItem[] = await getDisciplinasDoCargo(cargoId);
  let proximaOrdem = disciplinas.reduce((m, d) => Math.max(m, d.ordem || 0), 0) + 1;
  const materiaIdsPorRegra: string[][] = [];

  for (const regra of parsed.regras) {
    const lista: DisciplinaParaCasar[] = disciplinas.map((d) => ({ id: d.id, texto: d.texto, grupo: d.grupo ?? null }));
    const casamento = casarDisciplinasDaRegra(regra, lista);
    const ids = [...casamento.materiaIds];
    // Regra de bloco com disciplinas listadas: marca o grupo nas que ainda não têm.
    const nomeBloco = casamento.ehBloco ? regra.nome : null;
    if (nomeBloco) {
      for (const alvo of casamento.alvos) {
        if (alvo.via !== 'nome' && alvo.via !== 'parcial') continue;
        for (const d of alvo.disciplinas) {
          const item = disciplinas.find((x) => x.id === d.id);
          if (item && !item.grupo && normalizarTexto(item.texto) !== normalizarTexto(nomeBloco)) {
            await updateConteudoItem(item.id, { grupo: nomeBloco });
            item.grupo = nomeBloco;
          }
        }
      }
    }
    for (const faltante of casamento.faltantes) {
      if (!opcoes.criarDisciplinasFaltantes) {
        resultado.disciplinasNaoEncontradas.push(faltante);
        continue;
      }
      // Faltante cujo nome é o próprio bloco: cria uma disciplina com esse nome, sem grupo.
      const grupo = nomeBloco && normalizarTexto(faltante) !== normalizarTexto(nomeBloco) ? nomeBloco : null;
      const nova = await createConteudoItem({ cargo_id: cargoId, texto: faltante, grupo, ordem: proximaOrdem++ });
      disciplinas.push(nova);
      ids.push(nova.id);
      resultado.disciplinasCriadas.push(faltante);
    }
    materiaIdsPorRegra.push(Array.from(new Set(ids)));
  }

  // ---------- 2. Fase (configuração geral da prova) ----------
  const p = parsed.prova;
  const faseInput: UpdateFaseInput = {};
  if (p.formato_questoes) faseInput.formato_questoes = p.formato_questoes;
  if (p.formula_nota_final) faseInput.formula_nota_final = p.formula_nota_final;
  if (p.peso_nota_objetiva != null) faseInput.peso_nota_objetiva = p.peso_nota_objetiva;
  if (p.peso_nota_discursiva != null) faseInput.peso_nota_discursiva = p.peso_nota_discursiva;
  if (p.minimo_objetiva_valor != null && p.minimo_objetiva_tipo) {
    faseInput.minimo_objetiva_valor = p.minimo_objetiva_valor;
    faseInput.minimo_objetiva_tipo = p.minimo_objetiva_tipo;
  }
  if (p.nota_minima_geral != null) faseInput.nota_minima_geral = p.nota_minima_geral;
  if (p.anulada_conta_acerto != null) faseInput.anulada_conta_acerto = p.anulada_conta_acerto;
  if (p.composicao_nota_objetiva) faseInput.composicao_nota_objetiva = p.composicao_nota_objetiva;
  if (p.criterios_desempate.length > 0) faseInput.criterios_desempate = p.criterios_desempate;
  if (Object.keys(faseInput).length > 0) {
    await updateFase(faseId, faseInput);
    resultado.faseAtualizada = true;
  }

  // ---------- 3. Regras de aprovação ----------
  let ordemBase: number | undefined;
  if (opcoes.modoRegras === 'substituir') {
    const atuais = await getRegrasAprovacao(faseId);
    for (const r of atuais) {
      if (await deleteRegraAprovacao(r.id)) resultado.regrasRemovidas++;
    }
    ordemBase = 0;
  }
  for (let i = 0; i < parsed.regras.length; i++) {
    const r = parsed.regras[i];
    await createRegraAprovacao({
      fase_id: faseId,
      nome: r.nome,
      peso: r.peso ?? 1,
      questoes_previstas: r.questoes,
      pontos_por_acerto: r.pontos_por_acerto ?? 1,
      pontos_desconto_por_erro: r.desconto_por_erro ?? 0,
      minimo_acertos: r.minimo_acertos,
      minimo_percentual: r.minimo_percentual,
      minimo_pontos: r.minimo_pontos,
      clausula_livre: r.observacao,
      ordem: ordemBase != null ? ordemBase + i + 1 : undefined,
      materia_ids: materiaIdsPorRegra[i],
    });
    resultado.regrasCriadas++;
  }

  // ---------- 4. Discursiva ----------
  const d = parsed.discursiva;
  if (d) {
    const atual = await getDiscursivaConfig(faseId);
    const textoCriterios = d.criterios.length
      ? d.criterios.map((c) => `• ${c.nome}${c.pontos != null ? ` — ${c.pontos} ponto(s)` : ''}${c.percentual != null ? ` (${c.percentual}%)` : ''}`).join('\n')
      : null;
    const formulaTexto = [
      d.formula_texto,
      textoCriterios ? `Critérios:\n${textoCriterios}` : null,
      d.observacao ? `Observações:\n${d.observacao}` : null,
    ].filter(Boolean).join('\n\n') || null;

    const cfg: SalvarDiscursivaConfigInput = {};
    if (d.modalidade) cfg.modalidade = d.modalidade;
    else if (!atual) cfg.modalidade = 'redacao';
    if (d.tipo_texto) cfg.tipo_texto = d.tipo_texto;
    if (d.quantidade_textos != null) cfg.quantidade_textos = d.quantidade_textos;
    if (d.linhas_min != null) cfg.linhas_min = d.linhas_min;
    if (d.linhas_max != null) cfg.linhas_max = d.linhas_max;
    if (d.efeito_linhas_fora) cfg.efeito_linhas_fora = d.efeito_linhas_fora;
    if (d.linhas_fora_texto) cfg.penalidade_linhas_texto = d.linhas_fora_texto;
    if (d.nota_maxima != null) cfg.nota_maxima = d.nota_maxima;
    if (d.nota_minima != null) {
      cfg.nota_minima = d.nota_minima;
      cfg.nota_minima_tipo = d.nota_minima_tipo || 'pontos';
    }
    if (d.barreira_texto) cfg.barreira_texto = d.barreira_texto;
    if (d.duracao_minutos != null) cfg.duracao_minutos = d.duracao_minutos;
    if (d.formula_nota) cfg.formula_nota = d.formula_nota;
    if (formulaTexto) cfg.formula_texto = formulaTexto;
    if (d.desconto_por_erro != null) cfg.desconto_por_erro = d.desconto_por_erro;
    if (d.peso_nota_final_texto) cfg.peso_nota_final_texto = d.peso_nota_final_texto;
    if (d.estrutura.length > 0) cfg.estrutura_exigida = d.estrutura;
    if (d.instrumento) cfg.instrumento = d.instrumento;
    if (d.manuscrita != null) cfg.manuscrita = d.manuscrita;
    if (d.rascunho_conta != null) cfg.rascunho_conta = d.rascunho_conta;
    if (d.tempo_compartilhado != null) cfg.tempo_compartilhado = d.tempo_compartilhado;
    await salvarDiscursivaConfig(faseId, cfg);

    // Critérios de correção → estudo_fase_criterio (mesma tabela que o
    // modal "Regras da Discursiva" usa: peso_pontos, peso_origem, grupo).
    const criteriosAtuais = await getCriteriosAvaliacao(faseId);
    const zeradoresAtuais = await getZeradoresDiscursiva(faseId);
    const substituir = opcoes.modoRegras === 'substituir';
    if (substituir && d.criterios.length > 0) {
      for (const c of criteriosAtuais) await deleteCriterioAvaliacao(c.id);
    }
    if (substituir && d.zeradores.length > 0) {
      for (const z of zeradoresAtuais) await deleteZeradorDiscursiva(z.id);
    }
    const nomesCrit = new Set(substituir ? [] : criteriosAtuais.map((c) => normalizarTexto(c.nome)));
    const nomesZer = new Set(substituir ? [] : zeradoresAtuais.map((z) => normalizarTexto(z.descricao)));

    let criterios = 0;
    let ordemCrit = substituir ? 0 : criteriosAtuais.reduce((m, c) => Math.max(m, c.ordem || 0), 0);
    for (const c of d.criterios) {
      const n = normalizarTexto(c.nome);
      if (nomesCrit.has(n)) continue;
      nomesCrit.add(n);
      await createCriterioAvaliacao({
        fase_id: faseId,
        nome: c.nome,
        peso_pontos: c.pontos,
        peso_origem: c.pontos != null ? 'edital' : 'nao_informado',
        grupo: c.grupo,
        descricao: c.percentual != null ? `${c.percentual}% da nota da discursiva` : null,
        ordem: ++ordemCrit,
      });
      criterios++;
    }
    let zeradores = 0;
    for (const z of d.zeradores) {
      const n = normalizarTexto(z.descricao);
      if (nomesZer.has(n)) continue;
      nomesZer.add(n);
      await createZeradorDiscursiva({ fase_id: faseId, descricao: z.descricao, efeito: z.efeito });
      zeradores++;
    }

    // Eixos do edital → cronograma de temas (a IA gera temas a partir deles).
    let eixos = 0;
    if (d.eixos.length > 0) {
      let lista = d.eixos;
      if (!substituir) {
        const crono = await getCronogramaTemas(faseId);
        const atuais = crono?.temas_edital || [];
        const vistos = new Set(atuais.map(normalizarTexto));
        lista = [...atuais, ...d.eixos.filter((e) => !vistos.has(normalizarTexto(e)))];
      }
      await salvarCronogramaTemas(faseId, { temas_edital: lista });
      eixos = lista.length;
    }

    // Item da discursiva (disciplinas cobradas + orientação do edital).
    let item = 0;
    if (d.disciplinas_cobradas.length > 0 || d.orientacao_item || d.titulo_item) {
      const modalidade: ModalidadeDiscursiva = d.modalidade ?? atual?.modalidade ?? 'redacao';
      const tipoTexto = d.tipo_texto ?? atual?.tipo_texto ?? null;
      const titulo = d.titulo_item || `${MODALIDADE_TITULO[modalidade]}${tipoTexto ? ` — ${tipoTexto}` : ''}`;
      const dados: Partial<Omit<CreateItemDiscursivaInput, 'fase_id'>> = { titulo, modalidade };
      if (d.disciplinas_cobradas.length > 0) dados.disciplinas = d.disciplinas_cobradas;
      if (d.orientacao_item) dados.orientacao = d.orientacao_item;
      const itens = await getItensDiscursiva(faseId);
      const mesmoTitulo = itens.find((i) => normalizarTexto(i.titulo) === normalizarTexto(titulo));
      const alvo = substituir && itens.length === 1 ? itens[0] : mesmoTitulo;
      if (alvo) await updateItemDiscursiva(alvo.id, dados);
      else await createItemDiscursiva({ ...dados, fase_id: faseId, titulo });
      item = 1;
    }

    // Guia (orientações da banca, regras adicionais, estrutura, repertório).
    let guia = 0;
    if (d.guia.length > 0) {
      const guiaAtual = await getGuiaDiscursiva(faseId);
      if (substituir) {
        for (const g of guiaAtual) await deleteGuiaDiscursiva(g.id);
      }
      const chaveGuia = (tipo: string, titulo: string) => `${tipo}|${normalizarTexto(titulo)}`;
      const vistos = new Set(substituir ? [] : guiaAtual.map((g) => chaveGuia(g.tipo, g.titulo)));
      for (const g of d.guia) {
        const ch = chaveGuia(g.tipo, g.titulo);
        if (vistos.has(ch)) continue;
        vistos.add(ch);
        await createGuiaDiscursiva({ fase_id: faseId, tipo: g.tipo, titulo: g.titulo, conteudo: g.conteudo });
        guia++;
      }
    }

    resultado.discursiva = { criterios, zeradores, eixos, guia, item };
  }

  return resultado;
}
