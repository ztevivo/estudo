// ============================================
// MÓDULO ESTUDO — Fase 1: Cadastro de Concurso
// ============================================

export type StatusInteresseConcurso = 'avaliando' | 'vou_fazer' | 'nao_vou_fazer' | 'passado';

export type Concurso = {
  id: string;
  user_id: string;
  nome: string;
  orgao: string | null;
  banca: string | null;
  data_publicacao_edital: string | null;
  data_inscricao_inicio: string | null;
  data_inscricao_fim: string | null;
  link_oficial: string | null;
  status_interesse: StatusInteresseConcurso;
  /** Foto/imagem de identificação do concurso — pedido em
   *  14/set/2026, pra deixar organizado e facilitar identificação nos
   *  cards/listagens. */
  imagem_url: string | null;
  /** Valor da taxa de inscrição — pedido em 18/set/2026,
   *  importante pro usuário planejar quanto vai gastar naquele mês
   *  ou no seguinte, quando o prazo de pagamento chegar. */
  valor_inscricao: number | null;
  /** Vencimento do boleto da inscrição e se já foi paga (24/set/2026). */
  data_vencimento_inscricao?: string | null;
  inscricao_paga?: boolean;
  /** Catálogo padrão (02/out/2026): concursos que o admin cadastra e
   *  publica pra qualquer usuário importar com um clique. */
  catalogo_publicado?: boolean;
  catalogo_publicado_em?: string | null;
  catalogo_atualizado_em?: string | null;
  /** Preenchido na CÓPIA importada: id do concurso original do catálogo. */
  origem_catalogo_id?: string | null;
  origem_catalogo_importado_em?: string | null;
  created_at: string;
};

export type CreateConcursoInput = {
  nome: string;
  orgao?: string | null;
  banca?: string | null;
  data_publicacao_edital?: string | null;
  data_inscricao_inicio?: string | null;
  data_inscricao_fim?: string | null;
  link_oficial?: string | null;
  status_interesse?: StatusInteresseConcurso;
  imagem_url?: string | null;
  valor_inscricao?: number | null;
  data_vencimento_inscricao?: string | null;
  inscricao_paga?: boolean;
};

export type UpdateConcursoInput = Partial<CreateConcursoInput>;

export type EditalVersao = {
  id: string;
  concurso_id: string;
  numero_versao: number;
  data_publicacao: string | null;
  descricao_mudanca: string | null;
  anexo_url: string | null;
  created_at: string;
};

export type CreateEditalVersaoInput = {
  concurso_id: string;
  numero_versao: number;
  data_publicacao?: string | null;
  descricao_mudanca?: string | null;
  anexo_url?: string | null;
};

export type EscolaridadeCargo =
  | 'fundamental_incompleto' | 'fundamental_completo'
  | 'medio_incompleto' | 'medio_completo'
  | 'tecnico' | 'superior_incompleto' | 'superior_completo'
  | 'pos_graduacao' | 'mestrado' | 'doutorado';

export const ESCOLARIDADE_LABEL: Record<EscolaridadeCargo, string> = {
  fundamental_incompleto: 'Fundamental Incompleto',
  fundamental_completo: 'Fundamental Completo',
  medio_incompleto: 'Médio Incompleto',
  medio_completo: 'Médio Completo',
  tecnico: 'Técnico',
  superior_incompleto: 'Superior Incompleto',
  superior_completo: 'Superior Completo',
  pos_graduacao: 'Pós-graduação',
  mestrado: 'Mestrado',
  doutorado: 'Doutorado',
};

export type Cargo = {
  id: string;
  concurso_id: string;
  nome_cargo: string;
  vagas_gerais: number | null;
  vagas_cadastro_reserva: number | null;
  remuneracao: number | null;
  valor_inscricao: number | null;
  requisitos: string | null;
  /** Grau de escolaridade — vira lista fixa em 31/ago/2026 (pedido de
   *  o dono), separado de "requisitos" (que continua texto livre pra
   *  outras exigências, tipo CNH ou experiência mínima). */
  escolaridade: EscolaridadeCargo | null;
  /** Pedido em 17/set/2026, mesmo padrão já usado no
   *  Concurso — foto opcional do cargo (ex: brasão, farda, distintivo). */
  imagem_url: string | null;
  /** Cargo do catálogo de onde esta cópia veio (02/out/2026). */
  origem_catalogo_cargo_id?: string | null;
  created_at: string;
};

/** Catálogo padrão de concursos (02/out/2026) — retorno de
 *  estudo_catalogo_listar(). Só o que vem do edital; plano é do usuário. */
export type CatalogoCargo = {
  id: string;
  nome_cargo: string;
  escolaridade: EscolaridadeCargo | null;
  remuneracao: number | null;
  vagas_gerais: number | null;
  vagas_cadastro_reserva: number | null;
  imagem_url: string | null;
  /** O usuário já tem este cargo (importado) na conta dele. */
  importado: boolean;
  data_prova: string | null;
  etapas: number;
  disciplinas: number;
  topicos: number;
  regras: number;
  questoes: number;
  tem_discursiva: boolean;
  tem_taf: boolean;
};

export type CatalogoConcurso = {
  id: string;
  nome: string;
  orgao: string | null;
  banca: string | null;
  imagem_url: string | null;
  link_oficial: string | null;
  valor_inscricao: number | null;
  data_publicacao_edital: string | null;
  data_inscricao_inicio: string | null;
  data_inscricao_fim: string | null;
  atualizado_em: string | null;
  /** Id da cópia do usuário, se ele já importou este concurso. */
  meu_concurso_id: string | null;
  cargos: CatalogoCargo[];
};

export type CreateCargoInput = {
  concurso_id: string;
  nome_cargo: string;
  vagas_gerais?: number | null;
  vagas_cadastro_reserva?: number | null;
  remuneracao?: number | null;
  valor_inscricao?: number | null;
  requisitos?: string | null;
  escolaridade?: EscolaridadeCargo | null;
  imagem_url?: string | null;
};

export type UpdateCargoInput = Partial<Omit<CreateCargoInput, 'concurso_id'>>;

export type SituacaoUsuarioFase = 'aguardando' | 'fez_a_prova' | 'nao_fez';

export type Fase = {
  id: string;
  cargo_id: string;
  tipo_fase: string;
  data_fase: string | null;
  situacao_usuario: SituacaoUsuarioFase;
  resultado_status: string | null;
  nota: number | null;
  classificacao: number | null;
  /** Pedido em 22/set/2026, junto das Regras de Aprovação:
   *  além do mínimo por disciplina (cada regra tem o seu), alguns
   *  editais também exigem uma nota final mínima GERAL, somando tudo
   *  já com os pesos. Opcional — sem preencher, só o mínimo por
   *  disciplina de cada regra vale. */
  nota_minima_geral: number | null;
  /** Meta de simulados da fase (24/set/2026 — hub "Simulados feitos N/meta"). */
  meta_simulados?: number | null;
  /** Prazo Administrativo (28/set/2026): início do período e hora
   *  limite do último dia (data_fase continua sendo o término). */
  data_inicio?: string | null;
  hora_limite?: string | null;
  tipo_prova_cadastrada: string | null;
  tipo_gabarito_cadastrado: string | null;
  tipo_prova_realizada: string | null;
  tipo_gabarito_realizado: string | null;
  /** Posição na sequência do cargo (1ª fase, 2ª fase...) — pedido por
   *  o dono em 17/set/2026: a fase N só libera depois que a fase
   *  N-1 tiver sido realizada, independente da data. Nunca reordena
   *  sozinho — só muda se importar um cronograma novo ou o usuário
   *  editar manualmente. */
  ordem: number | null;
  /** Pedido em 17/set/2026: separa a JORNADA DE FASES E
   *  PROVAS (etapas que o usuário estuda e realiza — Objetiva,
   *  Discursiva, TAF... com cadeado sequencial) do FLUXO DO CONCURSO
   *  (marcos administrativos do certame — inscrição, isenção,
   *  pagamento, convocação, publicação de resultado — que só servem
   *  de aviso/prazo, sem cadeado, porque nem toda prova o usuário vai
   *  necessariamente fazer). */
  categoria: 'prova' | 'administrativa';
  /** Pedido em 17/set/2026: a ordem/posição da fase varia
   *  de concurso pra concurso (TAF pode ser a Fase 3 num, a Fase 5 em
   *  outro) — então o sistema não pode adivinhar qual página
   *  especializada mostrar só pela posição. Esse campo é escolhido
   *  no cadastro/importação e diz qual modelo de página usar,
   *  independente da ordem: 'questoes' = prova com Banco de Questões
   *  (padrão), 'discursiva_temas' = Temas Cotados, 'taf' =
   *  Configurar TAF, 'generico' = só o card de resultado, sem
   *  conteúdo especializado (fallback pra tipos ainda não
   *  construídos). */
  modelo_pagina: 'questoes' | 'discursiva_temas' | 'objetiva_e_discursiva' | 'taf' | 'psicologica' | 'exames_medicos' | 'investigacao_social' | 'titulos' | 'curso_formacao' | 'heteroidentificacao' | 'nomeacao_posse' | 'prova_pratica' | 'prazo_administrativo' | 'convocacao_resultado' | 'generico';
  /** Formato das questões da prova inteira (02/out/2026) — vira o
   *  padrão das questões novas dessa fase; cada questão ainda pode
   *  mudar. Null = não informado (cai em múltipla escolha A–D). */
  formato_questoes?: FormatoQuestoesFase | null;
  /** Fórmula da nota final (02/out/2026). Null/'media_ponderada' =
   *  média ponderada das regras; 'soma_objetiva_discursiva' = PF = PO + PD. */
  formula_nota_final?: FormulaNotaFinal | null;
  /** Pesos de PO e PD nas fórmulas que combinam objetiva e discursiva
   *  (null = 1). Ex.: PF = 1×PO + 2×PD. */
  peso_nota_objetiva?: number | null;
  peso_nota_discursiva?: number | null;
  /** Mínimo GLOBAL da objetiva (02/out/2026, edital SEAD/AP: "50% da
   *  pontuação total da prova objetiva"). Percentual = sobre o máximo
   *  possível (soma de questões × pontos de cada regra). */
  minimo_objetiva_valor?: number | null;
  minimo_objetiva_tipo?: 'pontos' | 'percentual' | null;
  /** Como a PO é composta (02/out/2026, edital da FCC): 'soma' (padrão)
   *  = soma dos pontos das regras × peso; 'media_ponderada' = média
   *  ponderada das regras (cada prova 0–10, PO = (1·CG + 2·CE)/3). */
  composicao_nota_objetiva?: 'soma' | 'media_ponderada' | null;
  /** Questão anulada conta como acerto pra todos (padrão false — liga
   *  quando o modelo da banca diz isso). */
  anulada_conta_acerto?: boolean;
  /** Critérios de desempate, na ordem do edital (só informativo). */
  criterios_desempate?: string[] | null;
  /** Modelo de avaliação da banca aplicado nessa fase (02/out/2026). */
  modelo_avaliacao_id?: string | null;
  modelo_avaliacao_aplicado_em?: string | null;
  created_at: string;
};

export type FormatoQuestoesFase = 'certo_errado' | 'multipla_a_e' | 'multipla_a_d' | 'discursiva';
export type FormulaNotaFinal = 'media_ponderada' | 'soma_regras' | 'soma_objetiva_discursiva' | 'media_objetiva_discursiva';

export const FORMATO_QUESTOES_LABEL: Record<FormatoQuestoesFase, string> = {
  certo_errado: 'Certo ou Errado (C/E)',
  multipla_a_e: 'Múltipla escolha — A a E',
  multipla_a_d: 'Múltipla escolha — A a D',
  discursiva: 'Discursiva',
};

export const FORMULA_NOTA_FINAL_LABEL: Record<FormulaNotaFinal, string> = {
  media_ponderada: 'Média ponderada das regras',
  soma_regras: 'Soma dos pontos das regras (PF = PO)',
  soma_objetiva_discursiva: 'PF = PO + PD (objetiva + discursiva)',
  media_objetiva_discursiva: 'PF = média ponderada de PO e PD',
};

export type CreateFaseInput = {
  cargo_id: string;
  tipo_fase: string;
  data_fase?: string | null;
  situacao_usuario?: SituacaoUsuarioFase;
  resultado_status?: string | null;
  nota?: number | null;
  classificacao?: number | null;
  nota_minima_geral?: number | null;
  tipo_prova_cadastrada?: string | null;
  tipo_gabarito_cadastrado?: string | null;
  tipo_prova_realizada?: string | null;
  tipo_gabarito_realizado?: string | null;
  /** Opcional — se não informado, createFase calcula automaticamente
   *  (última posição do cargo + 1). A importação de cronograma passa
   *  isso explicitamente pra manter a sequência do próprio MD. */
  ordem?: number | null;
  /** Opcional — default 'prova' (mantém compatibilidade com quem já
   *  cadastrava fase antes dessa distinção existir). */
  categoria?: 'prova' | 'administrativa';
  /** Opcional — default 'questoes'. */
  modelo_pagina?: 'questoes' | 'discursiva_temas' | 'objetiva_e_discursiva' | 'taf' | 'psicologica' | 'exames_medicos' | 'investigacao_social' | 'titulos' | 'curso_formacao' | 'heteroidentificacao' | 'nomeacao_posse' | 'prova_pratica' | 'prazo_administrativo' | 'convocacao_resultado' | 'generico';
  meta_simulados?: number | null;
  data_inicio?: string | null;
  hora_limite?: string | null;
  formato_questoes?: FormatoQuestoesFase | null;
  formula_nota_final?: FormulaNotaFinal | null;
  /** Pesos de PO e PD nas fórmulas que combinam objetiva e discursiva
   *  (null = 1). Ex.: PF = 1×PO + 2×PD. */
  peso_nota_objetiva?: number | null;
  peso_nota_discursiva?: number | null;
  /** Mínimo GLOBAL da objetiva (02/out/2026, edital SEAD/AP: "50% da
   *  pontuação total da prova objetiva"). Percentual = sobre o máximo
   *  possível (soma de questões × pontos de cada regra). */
  minimo_objetiva_valor?: number | null;
  minimo_objetiva_tipo?: 'pontos' | 'percentual' | null;
  /** Como a PO é composta (02/out/2026, edital da FCC): 'soma' (padrão)
   *  = soma dos pontos das regras × peso; 'media_ponderada' = média
   *  ponderada das regras (cada prova 0–10, PO = (1·CG + 2·CE)/3). */
  composicao_nota_objetiva?: 'soma' | 'media_ponderada' | null;
  /** Questão anulada conta como acerto pra todos (padrão false — liga
   *  quando o modelo da banca diz isso). */
  anulada_conta_acerto?: boolean;
  /** Critérios de desempate, na ordem do edital (só informativo). */
  criterios_desempate?: string[] | null;
  /** Modelo de avaliação da banca aplicado nessa fase (02/out/2026). */
  modelo_avaliacao_id?: string | null;
  modelo_avaliacao_aplicado_em?: string | null;
};

/** Passo a passo de uma etapa administrativa (28/set/2026). */
export type PassoFase = {
  id: string;
  fase_id: string;
  texto: string;
  descricao?: string | null;
  data_limite: string | null;
  concluido_em: string | null;
  ordem: number;
  created_at: string;
};

/** Comprovante anexado a uma etapa administrativa (28/set/2026). */
export type ComprovanteFase = {
  id: string;
  fase_id: string;
  nome_arquivo: string;
  tamanho_bytes: number | null;
  arquivo_url: string;
  created_at: string;
};

/** Convocação / Resultado (28/set/2026): dados do comunicado oficial
 *  informados pelo candidato. Nota objetiva e classificação continuam
 *  em estudo_fase (nota, classificacao). */
export type TipoComunicado = 'convocacao' | 'gabarito' | 'resultado_preliminar' | 'resultado_definitivo' | 'resultado_recurso';

export type ComunicadoFase = {
  fase_id: string;
  tipo: TipoComunicado | null;
  link_publicacao: string | null;
  nota_objetiva_max: number | null;
  nota_discursiva: number | null;
  nota_discursiva_max: number | null;
  vagas: number | null;
  situacao_resultado: 'aprovado' | 'eliminado' | 'aguardando' | null;
  situacao_obs: string | null;
  nota_corte: number | null;
  prazo_recurso: string | null;
  prova_data: string | null;
  portao_abre: string | null;
  portao_fecha: string | null;
  inicio_prova: string | null;
  local_nome: string | null;
  local_sala: string | null;
  local_endereco: string | null;
  levar_itens: { texto: string; ok: boolean }[];
  proibicoes: string | null;
  /** Heteroidentificação. */
  status_convocacao?: 'aguardando' | 'convocado' | 'compareceu' | 'nao_convocado' | null;
  parecer?: 'aguardando' | 'favoravel' | 'desfavoravel' | 'recurso_deferido' | 'recurso_indeferido' | null;
  parecer_obs?: string | null;
  created_at: string;
  updated_at: string;
};

/** Lembrete de prazo por fase e usuário (28/set/2026): disparado 1x/dia
 *  por estudo_disparar_lembretes() — sino do sistema e/ou e-mail. */
export type LembreteFase = {
  id: string;
  fase_id: string;
  user_id: string;
  dias_antes: number;
  ativo: boolean;
  canal_app: boolean;
  canal_email: boolean;
  ultimo_envio: string | null;
  created_at: string;
};

export type PenalidadeFase = {
  id: string;
  fase_id: string;
  tipo: 'desconto' | 'eliminacao';
  descricao: string;
  pontos: number | null;
  created_at: string;
};

export type SimuladoPratico = {
  id: string;
  fase_id: string;
  data: string;
  tempo: string | null;
  faltas: number;
  modulo: string | null;
  pontos: number | null;
  total: number | null;
  aprovado: boolean | null;
  observacoes: string | null;
  created_at: string;
};

export type DisciplinaCurso = {
  id: string;
  fase_id: string;
  modulo: string | null;
  nome: string;
  carga_horaria: number | null;
  professor: string | null;
  frequencia: number | null;
  nota: number | null;
  status: 'nao_iniciada' | 'em_andamento' | 'concluida';
  ordem: number;
  created_at: string;
};

export type RecursoFase = {
  id: string;
  fase_id: string;
  item: string;
  argumento: string | null;
  data_protocolo: string | null;
  situacao: 'rascunho' | 'protocolado' | 'deferido' | 'indeferido';
  created_at: string;
};

export type UpdateFaseInput = Partial<Omit<CreateFaseInput, 'cargo_id'>>;

export type TipoAnexoFase = 'prova' | 'gabarito_preliminar' | 'gabarito_definitivo';

export type FaseAnexo = {
  id: string;
  fase_id: string;
  tipo_anexo: TipoAnexoFase;
  arquivo_url: string;
  created_at: string;
};

/** Item de checklist genérico — pedido em 17/set/2026,
 *  usado nas fases de Exames Médicos, Investigação Social e
 *  Nomeação/Posse (mesma estrutura por baixo: item, agrupado numa
 *  categoria opcional, com status e um anexo próprio). */
export type StatusChecklistItem = 'pendente' | 'concluido' | 'expirado' | 'nao_aplica';

export type ChecklistItem = {
  id: string;
  fase_id: string;
  categoria: string | null;
  nome: string;
  status: StatusChecklistItem;
  observacao: string | null;
  data_validade: string | null;
  arquivo_url: string | null;
  ordem: number;
  /** 28/set/2026 (Stitch Exames Médicos): detalhe do item, clínica ou
   *  laboratório, data agendada e data de emissão do laudo. Opcionais. */
  descricao?: string | null;
  local?: string | null;
  data_agendada?: string | null;
  data_emissao?: string | null;
  /** Chave/código de autenticidade da certidão (Investigação Social). */
  codigo_validacao?: string | null;
  created_at: string;
};

/** Ficha de Informações Confidenciais (FIC) — dados biográficos do
 *  próprio usuário, reaproveitados em qualquer concurso (28/set/2026). */
export type SecaoFic = 'residencia' | 'profissional' | 'veiculo' | 'referencia';

export type FicRegistro = {
  id: string;
  owner_id: string;
  secao: SecaoFic;
  titulo: string;
  detalhe: string | null;
  periodo: string | null;
  confirmado: boolean;
  ordem: number;
  created_at: string;
};

/** Regras gerais de uma etapa com checklist (Exames Médicos,
 *  Investigação Social...) — 28/set/2026. */
export type EtapaConfig = {
  fase_id: string;
  carater: 'eliminatorio' | 'classificatorio' | 'eliminatorio_classificatorio' | null;
  aviso_edital: string | null;
  data_entrega: string | null;
  validade_dias: number | null;
  /** Modelo oficial para baixar (ex.: Ficha de Informações Confidenciais). */
  modelo_url?: string | null;
  /** Avaliação Psicológica: regulação (ex.: SATEPSI/CFP) e regras de
   *  recurso/entrevista devolutiva, uma por linha. */
  regulacao?: string | null;
  recurso_info?: string | null;
  /** Textos e números livres por tipo de etapa (Heteroidentificação,
   *  Curso de Formação, Nomeação e Posse, Prova Prática). */
  textos?: Record<string, string | number | boolean | null>;
  created_at: string;
  updated_at: string;
};

/** Item da Avaliação Psicológica (28/set/2026): aptidão requerida do
 *  perfil profissiográfico, indicador de contraindicação ou bateria de
 *  testes prevista no edital. */
export type TipoPsicoItem = 'aptidao' | 'contraindicacao' | 'bateria';

export type PsicoItem = {
  id: string;
  fase_id: string;
  tipo: TipoPsicoItem;
  nome: string;
  dimensao: string | null;
  descricao: string | null;
  criterio: string | null;
  recomendacao: string | null;
  instrumento: string | null;
  realizado: boolean;
  ordem: number;
  created_at: string;
};

export type CreateChecklistItemInput = {
  fase_id: string;
  categoria?: string | null;
  nome: string;
  status?: StatusChecklistItem;
  observacao?: string | null;
  data_validade?: string | null;
  arquivo_url?: string | null;
  descricao?: string | null;
  local?: string | null;
  data_agendada?: string | null;
  data_emissao?: string | null;
  codigo_validacao?: string | null;
  ordem?: number;
};

export type UpdateChecklistItemInput = Partial<Omit<CreateChecklistItemInput, 'fase_id'>>;

/** Modalidade/Critério com índice ou peso — pedido em
 *  18/set/2026, usado no TAF (índice masc/fem) e na Prova Prática
 *  (peso em pontos + nota de corte). Cada fase usa só os campos do
 *  seu próprio contexto — o modelo_pagina da fase já diz qual é. */
export type CriterioAvaliacao = {
  id: string;
  fase_id: string;
  nome: string;
  icone: string | null;
  descricao: string | null;
  regra: string | null;
  indice_masculino: string | null;
  indice_feminino: string | null;
  peso_pontos: number | null;
  nota_corte: number | null;
  ordem: number;
  /** Discursiva (23/set/2026): de qual item do edital o critério veio
   *  e se o peso foi dado pelo edital, suposto pelo usuário ou não
   *  informado. Opcionais — TAF/Prova Prática não usam. */
  item_edital?: string | null;
  peso_origem?: PesoOrigem | null;
  /** Item da prova a que o critério se aplica (null = prova inteira). */
  item_id?: string | null;
  /** Conteúdo x expressão (língua) — usado nas fórmulas por banca. */
  grupo?: GrupoCriterio | null;
  /** Prova Prática (28/set/2026): bloco/etapa do barema e se o
   *  candidato já domina o item no treino. */
  bloco?: string | null;
  dominado?: boolean;
  /** TAF (28/set/2026, tela do Stitch): a quem a modalidade se aplica,
   *  tempo limite e tentativas permitidas. Opcionais. */
  genero?: GeneroModalidade | null;
  tempo_limite?: string | null;
  tentativas?: string | null;
  created_at: string;
};

export type GeneroModalidade = 'ambos' | 'masculino' | 'feminino';

/** Dados gerais do TAF que valem para a fase inteira (28/set/2026). */
export type TafConfig = {
  fase_id: string;
  carater: 'eliminatorio' | 'classificatorio' | 'eliminatorio_classificatorio' | null;
  vestimenta: string | null;
  atestado: string | null;
  created_at: string;
  updated_at: string;
};

export type GrupoCriterio = 'conteudo' | 'expressao';

export type PesoOrigem = 'edital' | 'suposicao' | 'nao_informado';

export type CreateCriterioAvaliacaoInput = {
  fase_id: string;
  nome: string;
  icone?: string | null;
  descricao?: string | null;
  regra?: string | null;
  indice_masculino?: string | null;
  indice_feminino?: string | null;
  peso_pontos?: number | null;
  nota_corte?: number | null;
  ordem?: number;
  item_edital?: string | null;
  peso_origem?: PesoOrigem | null;
  item_id?: string | null;
  grupo?: GrupoCriterio | null;
  genero?: GeneroModalidade | null;
  tempo_limite?: string | null;
  bloco?: string | null;
  dominado?: boolean;
  tentativas?: string | null;
};

export type UpdateCriterioAvaliacaoInput = Partial<Omit<CreateCriterioAvaliacaoInput, 'fase_id'>>;

export type RegistroCriterio = {
  id: string;
  criterio_id: string;
  data_simulado: string;
  resultado_obtido: string;
  atingiu_indice: boolean;
  observacoes: string | null;
  created_at: string;
};

export type CreateRegistroCriterioInput = {
  criterio_id: string;
  data_simulado: string;
  resultado_obtido: string;
  atingiu_indice: boolean;
  observacoes?: string | null;
};

/** Tema Cotado (Discursiva) + prática de redação — pedido por
 *  o dono em 19/set/2026: "Prova Discursiva" precisa do mesmo
 *  tratamento que "Prova Objetiva" já tem — praticar de verdade
 *  antes da prova, com histórico. Ampliado em 22/set/2026 com a
 *  sugestão de temas por IA: origem diz se foi o usuário quem
 *  cadastrou ou se veio da IA; margem_seguranca marca os temas
 *  extras que a IA sugere por já estar "no ar" recentemente, mesmo
 *  sem pedido explícito; contexto_ia e fontes_ia guardam o
 *  raciocínio e os links que embasaram a sugestão. */
export type TemaCotado = {
  id: string;
  fase_id: string;
  titulo: string;
  area: string | null;
  observacao: string | null;
  ordem: number;
  origem: 'manual' | 'ia';
  margem_seguranca: boolean;
  contexto_ia: string | null;
  fontes_ia: { titulo: string; url: string }[] | null;
  gerado_em: string | null;
  /** Pedido em 22/set/2026: tema gerado pela IA nasce
   *  "pendente de revisão" (aceito=false) — só entra na lista
   *  principal de treino depois que o usuário clicar em "Aceitar".
   *  Cadastro manual já nasce aceito=true (não tem etapa de revisão). */
  aceito: boolean;
  /** Espelho da Banca — pedido em 23/set/2026: referência
   *  REAL que o próprio usuário encontra e anexa/cola (nunca gerado
   *  ou inventado pelo sistema). */
  espelho_url: string | null;
  espelho_texto: string | null;
  /** 23/set/2026: item da prova (ex.: "Questão 2 – Processo Penal") e o
   *  enunciado/caso/textos de apoio exatamente como a banca apresenta. */
  item_id?: string | null;
  enunciado?: string | null;
  created_at: string;
};

/** Cronograma de geração automática de temas — pedido em
 *  22/set/2026. Uma linha por fase (Discursiva), configurando
 *  quantos temas a IA deve sugerir por semana e se deve incluir a
 *  margem de segurança (temas emergentes, além da quantidade
 *  pedida). */
export type CronogramaTemas = {
  fase_id: string;
  quantidade_por_semana: number;
  margem_seguranca_ativa: boolean;
  indicacao_manual_tema: string | null;
  /** Pedido em 23/set/2026: alguns editais listam os
   *  temas da discursiva SEPARADAMENTE do conteúdo programático (ex:
   *  "Atualidades em Segurança Pública", "Gestão de Crises"); outros
   *  só apontam dentro do próprio conteúdo programático, sem lista
   *  própria. Quando preenchido, a IA busca com base NESSA lista em
   *  vez do conteúdo programático genérico. */
  temas_edital: string[] | null;
  ultima_geracao_em: string | null;
  ativo: boolean;
  created_at: string;
};

export type UpdateCronogramaTemasInput = Partial<Omit<CronogramaTemas, 'fase_id' | 'created_at'>>;

export type CreateTemaCotadoInput = {
  fase_id: string;
  titulo: string;
  area?: string | null;
  observacao?: string | null;
  item_id?: string | null;
  enunciado?: string | null;
  ordem?: number;
  origem?: 'manual' | 'ia';
  margem_seguranca?: boolean;
  contexto_ia?: string | null;
  fontes_ia?: { titulo: string; url: string }[] | null;
  gerado_em?: string | null;
  aceito?: boolean;
  espelho_url?: string | null;
  espelho_texto?: string | null;
};

/** Caderno de Caligrafia — pedido em 23/set/2026 (Grupo
 *  C). Pode nascer de uma redação já corrigida (transformando o
 *  texto num caderno pra treinar caligrafia), digitado manualmente,
 *  ou vindo do banco geral pra impressão avulsa. */
export type CadernoCaligrafia = {
  id: string;
  fase_id: string;
  pratica_id: string | null;
  origem: 'redacao_corrigida' | 'manual' | 'banco_geral' | 'redacao_treino';
  titulo: string | null;
  texto_base: string;
  pdf_url: string | null;
  /** Letras treinadas no aquecimento focado (24/set/2026). */
  foco_letras?: string[] | null;
  /** "cobrir" = texto em cinza para passar a caneta por cima. */
  modo?: 'copiar' | 'cobrir';
  tema_id?: string | null;
  pontos_chave?: string[] | null;
  /** Um caderno = um treino (24/set/2026). 'completo' = cadernos antigos. */
  tipo_treino?: 'completo' | 'aquecimento' | 'cobrir_folha' | 'copiar_folha' | 'simulado' | 'cobrir' | 'copiar';
  estilo_letra?: 'forma' | 'cursiva';
  grupo_id?: string | null;
  proposta?: string | null;
  gerado_em: string;
  created_at: string;
};

export type CreateCadernoCaligrafiaInput = {
  fase_id: string;
  pratica_id?: string | null;
  origem?: 'redacao_corrigida' | 'manual' | 'banco_geral' | 'redacao_treino';
  titulo?: string | null;
  texto_base: string;
  pdf_url?: string | null;
};

/** Registro de prática de caligrafia — o usuário sobe uma foto do
 *  caderno já praticado, e a IA analisa (legibilidade, uniformidade,
 *  feedback, nota conforme as regras do concurso). */
export type PraticaCaligrafia = {
  id: string;
  caderno_id: string;
  foto_url: string;
  data_pratica: string;
  legibilidade: string | null;
  uniformidade: string | null;
  feedback_geral: string | null;
  nota_atribuida: number | null;
  /** Análise estruturada (24/set/2026) — alimenta o próximo caderno. */
  letras_atencao?: string[] | null;
  pontos_fortes?: string[] | null;
  orientacoes?: string[] | null;
  exercicios_sugeridos?: string[] | null;
  gerado_em: string;
  created_at: string;
};

/** Banco de Textos Avulso pra Caligrafia — pedido em
 *  23/set/2026. Recurso GLOBAL (não amarrado a fase/cargo/usuário) —
 *  a IA alimenta periodicamente com textos pensados pra técnica de
 *  caligrafia (variedade de letras/ligaduras) misturados com textos
 *  famosos/citações de domínio público, pro usuário treinar a letra
 *  E aproveitar a leitura ao mesmo tempo. */
export type CategoriaTextoCaligrafia = 'exercicio_letras' | 'pangrama' | 'texto_famoso' | 'citacao' | 'trecho_literario';

export type TextoBancoCaligrafia = {
  id: string;
  texto: string;
  categoria: CategoriaTextoCaligrafia;
  autor: string | null;
  fonte: string | null;
  dificuldade: 'iniciante' | 'intermediario' | 'avancado' | null;
  gerado_por: 'manual' | 'ia';
  gerado_em: string;
  created_at: string;
};

/** Redação Modelo gerada por IA — pedido em 23/set/2026,
 *  SEMPRE identificada como sugestão da IA, nunca como documento
 *  oficial da banca. */
export type RedacaoModelo = {
  id: string;
  tema_id: string;
  texto: string;
  gerado_em: string;
  created_at: string;
};

export type PraticaTema = {
  id: string;
  tema_id: string;
  data_pratica: string;
  tempo_gasto_minutos: number | null;
  nota_atribuida: number | null;
  observacoes: string | null;
  /** Texto de fato escrito pelo aluno — pedido em
   *  23/set/2026 (Grupo B, correção por IA), sem isso a IA não tem
   *  o que analisar. */
  texto_redacao: string | null;
  /** Pedido em 23/set/2026: dá pra salvar uma prática
   *  ainda em andamento (sem nota, texto parcial) e retomar depois —
   *  'rascunho' até o usuário marcar como concluída. */
  status: 'rascunho' | 'concluida';
  /** Linhas que o texto ocupou na folha manuscrita (23/set/2026) —
   *  texto digitado não diz quantas linhas dá à mão, então é o próprio
   *  aluno que informa depois de passar a limpo. */
  linhas_folha?: number | null;
  /** Foto da folha manuscrita e o que a transcrição apurou (24/set/2026). */
  fotos_folha?: string[] | null;
  legibilidade_folha?: string | null;
  palavras_ilegiveis?: number | null;
  created_at: string;
};

export type CreatePraticaTemaInput = {
  tema_id: string;
  data_pratica: string;
  tempo_gasto_minutos?: number | null;
  nota_atribuida?: number | null;
  observacoes?: string | null;
  texto_redacao?: string | null;
  status?: 'rascunho' | 'concluida';
  linhas_folha?: number | null;
  fotos_folha?: string[] | null;
  legibilidade_folha?: string | null;
  palavras_ilegiveis?: number | null;
};

export type UpdatePraticaTemaInput = Partial<Omit<CreatePraticaTemaInput, 'tema_id'>>;

/** Correção de Redação por IA (Nível 1) — pedido em
 *  23/set/2026: a IA lê o texto do aluno, aponta erros/inconsistências
 *  de português, dá uma opinião geral, sugere assuntos pra revisar e
 *  links de apoio. */
export type ErroIdentificado = { trecho: string; tipo: string; explicacao: string };

export type CorrecaoIA = {
  id: string;
  pratica_id: string;
  erros_identificados: ErroIdentificado[] | null;
  opiniao_geral: string | null;
  assuntos_revisao: string[] | null;
  links_sugeridos: { titulo: string; url: string }[] | null;
  /** Correção com as regras do edital (23/set/2026). Correções antigas
   *  ficam com regras_aplicadas=false e os campos abaixo vazios. */
  regras_aplicadas?: boolean;
  notas_criterios?: NotaCriterioCorrecao[] | null;
  zeradores_detectados?: ZeradorDetectado[] | null;
  analise_linhas?: string | null;
  analise_estrutura?: string | null;
  nota_estimada?: number | null;
  nota_maxima?: number | null;
  aprovado?: boolean | null;
  pesos_supostos?: boolean;
  numero_erros_linguisticos?: number | null;
  calculo_nota?: string | null;
  gerado_em: string;
  created_at: string;
};

export type NotaCriterioCorrecao = {
  criterio: string;
  item_edital: string | null;
  percentual: number;
  pontos: number | null;
  peso: number | null;
  comentario: string;
};

export type ZeradorDetectado = { descricao: string; efeito: EfeitoZerador; justificativa: string };

// ============================================
// REGRAS DA PROVA DISCURSIVA (edital) — 23/set/2026
// ============================================

export type ModalidadeDiscursiva = 'redacao' | 'questao_discursiva' | 'caso_concreto' | 'peca' | 'estudo_caso';
export type EfeitoLinhasFora = 'zera' | 'desconta' | 'sem_efeito' | 'nao_informado';
export type EfeitoZerador = 'zera' | 'desconta' | 'elimina';
export type TipoGuiaDiscursiva = 'estrutura' | 'repertorio' | 'modelo_referencia' | 'orientacao_banca' | 'conteudo' | 'regra_adicional';

export type DiscursivaConfig = {
  fase_id: string;
  modalidade: ModalidadeDiscursiva;
  tipo_texto: string | null;
  estrutura_exigida: string[] | null;
  quantidade_textos: number;
  linhas_min: number | null;
  linhas_max: number | null;
  efeito_linhas_fora: EfeitoLinhasFora;
  penalidade_linhas_texto: string | null;
  linhas_definidas_no_caderno: boolean;
  nota_maxima: number | null;
  nota_minima: number | null;
  nota_minima_tipo: 'pontos' | 'percentual';
  barreira_posicao_max: number | null;
  barreira_texto: string | null;
  duracao_minutos: number | null;
  tempo_compartilhado: boolean;
  manuscrita: boolean;
  instrumento: string | null;
  rascunho_conta: boolean;
  peso_nota_final_texto: string | null;
  recurso_texto: string | null;
  trecho_edital: string | null;
  referencias_edital: Record<string, string>;
  formula_nota: FormulaNota;
  formula_texto: string | null;
  desconto_por_erro: number | null;
  /** Última vez que o edital foi lido pela IA na aba "Ler edital". */
  edital_lido_em?: string | null;
  created_at: string;
  updated_at: string;
};

export type FormulaNota = 'soma_criterios' | 'cebraspe_nc_ne' | 'media_itens' | 'personalizada';

/** Item da prova discursiva (redação, questão, peça, caso). Campos
 *  vazios herdam da config da prova. */
export type ItemDiscursiva = {
  id: string;
  fase_id: string;
  titulo: string;
  modalidade: ModalidadeDiscursiva | null;
  tipo_texto: string | null;
  estrutura_exigida: string[] | null;
  linhas_min: number | null;
  linhas_max: number | null;
  efeito_linhas_fora: EfeitoLinhasFora | null;
  nota_maxima: number | null;
  nota_minima: number | null;
  disciplinas: string[] | null;
  orientacao: string | null;
  item_edital: string | null;
  ordem: number;
  created_at: string;
};

export type CreateItemDiscursivaInput = Partial<Omit<ItemDiscursiva, 'id' | 'fase_id' | 'ordem' | 'created_at'>> & { fase_id: string; titulo: string };

export type SalvarDiscursivaConfigInput = Partial<Omit<DiscursivaConfig, 'fase_id' | 'created_at' | 'updated_at'>>;

export type ZeradorDiscursiva = {
  id: string;
  fase_id: string;
  item_id: string | null;
  descricao: string;
  efeito: EfeitoZerador;
  verificavel_por_ia: boolean;
  item_edital: string | null;
  ordem: number;
  created_at: string;
};

export type CreateZeradorDiscursivaInput = {
  fase_id: string;
  item_id?: string | null;
  descricao: string;
  efeito?: EfeitoZerador;
  verificavel_por_ia?: boolean;
  item_edital?: string | null;
};

export type GuiaDiscursiva = {
  id: string;
  fase_id: string;
  item_id: string | null;
  tipo: TipoGuiaDiscursiva;
  titulo: string;
  conteudo: string | null;
  ordem: number;
  created_at: string;
};

export type CreateGuiaDiscursivaInput = {
  fase_id: string;
  item_id?: string | null;
  tipo: TipoGuiaDiscursiva;
  titulo: string;
  conteudo?: string | null;
};

/** Correção do Mentor/Orientador — o usuário sobe a correção feita
 *  por um profissional (mentoria, curso, orientação particular).
 *  tipo_orientacao é texto livre (nome comum na atualidade, como o
 *  próprio dono pediu — "mentoria" ou qualquer outro termo). */
export type CorrecaoMentor = {
  id: string;
  pratica_id: string;
  tipo_orientacao: string | null;
  anexo_url: string | null;
  observacoes_mentor: string | null;
  /** Nota que o mentor deu (24/set/2026). */
  nota_mentor?: number | null;
  created_at: string;
};

export type CreateCorrecaoMentorInput = {
  pratica_id: string;
  tipo_orientacao?: string | null;
  anexo_url?: string | null;
  nota_mentor?: number | null;
  observacoes_mentor?: string | null;
};

/** Correção Nível 2 — a IA analisa o parecer do mentor (a pedido do
 *  usuário) e dá sua própria opinião, concordando ou discordando de
 *  pontos específicos. Nem o mentor nem a IA são infalíveis — a ideia
 *  é ter as duas visões registradas pra acompanhar a evolução. */
export type AnaliseMentorIA = {
  id: string;
  correcao_mentor_id: string;
  concordancias: string[] | null;
  discordancias: string[] | null;
  pontos_adicionais: string | null;
  opiniao_geral: string | null;
  /** Comparação IA × mentor (24/set/2026). Análises antigas vêm vazias. */
  correcao_ia_id?: string | null;
  alinhamento?: 'alinhado' | 'parcial' | 'divergente' | null;
  avaliacao_mentor?: string | null;
  orientacoes_certas?: string[] | null;
  orientacoes_questionaveis?: string[] | null;
  comparacao_criterios?: { criterio: string; ia: string; mentor: string; comentario: string }[] | null;
  nota_ia_original?: number | null;
  nota_mentor?: number | null;
  nota_reavaliada?: number | null;
  nota_maxima?: number | null;
  calculo_reavaliado?: string | null;
  gerado_em: string;
  created_at: string;
};

/** Categoria de Título (alínea do edital) + documentos comprovados —
 *  pedido em 18/set/2026, Prova de Títulos. Soma
 *  automática dos pontos dos documentos, respeitando o teto máximo
 *  da categoria. */
export type CategoriaTitulo = {
  id: string;
  fase_id: string;
  nome: string;
  alinea: string | null;
  valor_unitario: number;
  teto_maximo: number;
  ordem: number;
  created_at: string;
};

export type CreateCategoriaTituloInput = {
  fase_id: string;
  nome: string;
  alinea?: string | null;
  valor_unitario: number;
  teto_maximo: number;
  ordem?: number;
};

export type StatusDocumentoTitulo = 'pendente' | 'homologado' | 'indeferido';

export type DocumentoTitulo = {
  id: string;
  categoria_id: string;
  nome: string;
  instituicao: string | null;
  data_conclusao: string | null;
  pontos_atribuidos: number | null;
  status: StatusDocumentoTitulo;
  anexo_url: string | null;
  created_at: string;
};

export type CreateDocumentoTituloInput = {
  categoria_id: string;
  nome: string;
  instituicao?: string | null;
  data_conclusao?: string | null;
  pontos_atribuidos?: number | null;
  status?: StatusDocumentoTitulo;
  anexo_url?: string | null;
};

export type UpdateDocumentoTituloInput = Partial<Omit<CreateDocumentoTituloInput, 'categoria_id'>>;

/** Regra de Aprovação (Prova Objetiva) — pedido em
 *  22/set/2026, depois de pesquisar como FCC/FGV/Cebraspe calculam:
 *  não existe um formato único (média ponderada, desconto por erro
 *  estilo Cebraspe, eliminação por disciplina...), então cada regra
 *  é um bloco livre — o usuário só preenche os campos que aquele
 *  edital realmente usa. Vinculada a uma ou mais matérias do
 *  Conteúdo Programático pra o sistema saber de onde tirar os
 *  acertos/erros reais na hora de calcular. */
export type RegraAprovacao = {
  id: string;
  fase_id: string;
  nome: string;
  peso: number;
  questoes_previstas: number | null;
  pontos_por_acerto: number;
  pontos_desconto_por_erro: number;
  minimo_acertos: number | null;
  minimo_percentual: number | null;
  /** Mínimo em pontos nesse bloco (02/out/2026). */
  minimo_pontos?: number | null;
  clausula_livre: string | null;
  ordem: number;
  created_at: string;
};

export type CreateRegraAprovacaoInput = {
  fase_id: string;
  nome: string;
  peso?: number;
  questoes_previstas?: number | null;
  pontos_por_acerto?: number;
  pontos_desconto_por_erro?: number;
  minimo_acertos?: number | null;
  minimo_percentual?: number | null;
  minimo_pontos?: number | null;
  clausula_livre?: string | null;
  ordem?: number;
  /** IDs de matérias do conteúdo programático que essa regra cobre —
   *  passado na criação, grava os vínculos junto. */
  materia_ids?: string[];
};

export type UpdateRegraAprovacaoInput = Partial<Omit<CreateRegraAprovacaoInput, 'fase_id'>>;

/** Resultado completo do cálculo da fase (02/out/2026: inclui a
 *  fórmula PF = PO + PD). */
export type ResultadoNotaFase = {
  resultados: ResultadoRegraAprovacao[];
  notaFinal: number | null;
  eliminadoGeral: boolean;
  formula: FormulaNotaFinal;
  /** Só na fórmula soma: PO = soma dos pontos das regras (× peso). */
  notaObjetiva: number | null;
  /** Só na fórmula soma: PD vinda do resultado da fase (ou da fase
   *  discursiva do mesmo cargo). Null = ainda não lançada. */
  notaDiscursiva: number | null;
  origemNotaDiscursiva: string | null;
  /** Pontuação máxima possível da objetiva (Σ questões × pontos). */
  notaObjetivaMaxima: number | null;
  /** Motivos de eliminação, em texto, pra mostrar na tela. */
  motivosEliminacao: string[];
};

export type ResultadoRegraAprovacao = {
  regra: RegraAprovacao;
  acertos: number;
  erros: number;
  pontuacao: number;
  eliminado: boolean;
};

// Desempenho por disciplina da fase (resultado REAL da prova, não
// treino/simulado) — pedido do usuário: toda prova é dividida por
// matéria, então lança acertos/erros em cada disciplina cadastrada no
// conteúdo programático.
export type FaseDisciplinaResultado = {
  id: string;
  fase_id: string;
  disciplina_id: string;
  acertos: number;
  erros: number;
  created_at: string;
};

// ============================================
// MÓDULO ESTUDO — Fase 2: Conteúdo Programático
// ============================================

export type ConteudoItem = {
  id: string;
  /** Null = disciplina "avulsa"/reutilizável, sem cargo vinculado no
   *  momento — pedido em 31/ago/2026, pra sobreviver à
   *  exclusão do concurso e poder ser reaproveitada depois. */
  cargo_id: string | null;
  owner_id: string;
  parent_id: string | null;
  texto: string;
  ordem: number;
  /** True quando esse item foi CRIADO automaticamente pela IA
   *  (sugerir tópico) porque nenhum item já cadastrado bateu com
   *  confiança — pedido em 17/set/2026: precisa ficar bem
   *  visível que esse tópico não estava no edital original, pra não
   *  passar como se fosse conteúdo oficial da prova. */
  fora_do_edital: boolean;
  /** Bloco da disciplina (só itens de 1º nível) — "Conhecimentos
   *  Básicos", "Conhecimentos Específicos"... (02/out/2026). A regra
   *  de aprovação com o mesmo nome marca essas disciplinas sozinha. */
  grupo?: string | null;
  created_at: string;
};

export type CreateConteudoItemInput = {
  cargo_id: string;
  parent_id?: string | null;
  texto: string;
  ordem?: number;
  grupo?: string | null;
};

export type UpdateConteudoItemInput = {
  texto?: string;
  ordem?: number;
  grupo?: string | null;
};

// Nó já com os filhos resolvidos — montado no client a partir da lista
// plana que vem do banco, pra renderizar a árvore sem N chamadas.
export type ConteudoItemComFilhos = ConteudoItem & { filhos: ConteudoItemComFilhos[] };

// ============================================
// MÓDULO ESTUDO — Fase 3: Banco de Questões
// ============================================

export type TipoQuestao = 'multipla_escolha' | 'certo_errado' | 'discursiva';
export type SituacaoQuestao = 'vigente' | 'anulada';

export type Questao = {
  id: string;
  /** Null = questão avulsa, não vinculada a nenhuma prova — pedido
   *  em 30/ago/2026 (banco de questões). */
  fase_id: string | null;
  /** Dono direto da questão — existe justamente pra ela continuar
   *  acessível mesmo sem fase_id (avulsa, ou desvinculada depois que
   *  o concurso/cargo/fase foi excluído). */
  owner_id: string;
  numero_na_prova: number | null;
  /** Código único e estável da questão (ex: exibir como "Q-1029") —
   *  pedido em 16/set/2026, pra identificar a questão em
   *  treinos/simulados e nos reportes de erro. Gerado automaticamente
   *  pelo banco (serial), nunca muda depois de criado. */
  numero_sequencial: number;
  tipo: TipoQuestao;
  texto_apoio: string | null;
  enunciado: string;
  gabarito_comentado: string | null;
  situacao: SituacaoQuestao;
  /** Se true, o conteúdo dessa questão (enunciado/alternativas/
   *  gabarito/tópicos) fica visível pra outros usuários no Acervo
   *  Compartilhado — pedido em 16/set/2026. Nunca expõe
   *  histórico de desempenho, anotações ou métricas, que ficam em
   *  outras tabelas, sempre isoladas por owner_id. */
  compartilhada: boolean;
  /** Se essa questão foi INCORPORADA do Acervo Compartilhado, guarda
   *  o id da questão original — pedido em 17/set/2026,
   *  só pra rotear reportes de erro de volta pra quem compartilhou.
   *  Nunca exibido como um vínculo de dado pessoal; é só um ponteiro
   *  técnico usado no backend. */
  origem_questao_id: string | null;
  ativo: boolean;
  created_at: string;
};

export type CreateQuestaoInput = {
  /** Omitir ou null = cria como questão avulsa (banco de questões,
   *  sem vínculo com nenhuma prova). */
  fase_id?: string | null;
  numero_na_prova?: number | null;
  tipo: TipoQuestao;
  texto_apoio?: string | null;
  enunciado: string;
  gabarito_comentado?: string | null;
  ativo?: boolean;
};

export type UpdateQuestaoInput = Partial<Omit<CreateQuestaoInput, 'fase_id'>>;

export type QuestaoAlternativa = {
  id: string;
  questao_id: string;
  letra: string;
  texto: string;
  correta: boolean;
};

export type TipoEventoGabarito = 'gabarito_alterado' | 'anulada';

export type QuestaoGabaritoHistorico = {
  id: string;
  questao_id: string;
  tipo_evento: TipoEventoGabarito;
  gabarito_anterior: string | null;
  gabarito_novo: string | null;
  data_evento: string | null;
  observacao: string | null;
  created_at: string;
};

// Questão com tudo já carregado junto — usado nas telas de detalhe/edição.
export type QuestaoCompleta = Questao & {
  alternativas: QuestaoAlternativa[];
  topicoIds: string[];
  historico: QuestaoGabaritoHistorico[];
};

// Cartão-resposta real — o que o usuário efetivamente marcou na prova de
// verdade, opcional, questão por questão.
export type QuestaoRespostaReal = {
  id: string;
  questao_id: string;
  resposta_marcada: string;
  correta: boolean | null;
  created_at: string;
};

// ============================================
// MÓDULO ESTUDO — Fase 5: Análise de Desempenho
// ============================================

// Acumulado = inclui o próprio tópico + todos os descendentes na árvore.
export type EstatisticaTopico = {
  corretas: number;
  erradas: number;
};

// ============================================
// MÓDULO ESTUDO — Fase 6: Social (Grupos, Ranking, Duelo)
// ============================================

export type StatusMembroGrupo = 'pendente' | 'aceito';

export type Grupo = {
  id: string;
  nome: string;
  criado_por: string;
  created_at: string;
};

export type GrupoMembro = {
  id: string;
  grupo_id: string;
  user_id: string;
  status: StatusMembroGrupo;
  created_at: string;
};

// Membro com o convite já resolvido, pra exibir nome/e-mail na tela sem
// consulta separada.
export type GrupoMembroComPerfil = GrupoMembro & {
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type RankingMembro = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  corretas: number;
  avaliaveis: number;
  tempo_medio_segundos: number;
  dias_distintos: number;
  // Calculado no client a partir da fórmula documentada na migration 085.
  score: number;
};

export type StatusDuelo = 'pendente' | 'aceito' | 'recusado' | 'concluido';

export type Duelo = {
  id: string;
  grupo_id: string;
  desafiante_id: string;
  desafiado_id: string;
  cargo_id: string;
  questao_ids: string[];
  status: StatusDuelo;
  tentativa_desafiante_id: string | null;
  tentativa_desafiado_id: string | null;
  vencedor_id: string | null;
  created_at: string;
};

// Compartilhamento de conteúdo programático entre usuários (pendência da
// Fase 6, feita à parte).
export type ConteudoCompartilhamento = {
  id: string;
  cargo_id: string;
  compartilhado_por: string;
  compartilhado_com: string;
  cargo_nome: string;
  concurso_nome: string;
  created_at: string;
};

export type ConteudoCompartilhamentoComPerfil = ConteudoCompartilhamento & {
  compartilhado_por_nome: string | null;
};

// ============================================
// RESUMO DO DASHBOARD (Estudo)
// ============================================

export type ProximaProva = {
  faseId: string;
  dataFase: string;
  concursoId: string;
  concursoNome: string;
  cargoNome: string;
};

export type ResumoDashboardEstudo = {
  totalConcursos: number;
  provasProximas30Dias: number;
  inscricoesAbertas: number;
  proximaProva: ProximaProva | null;
  proximaDataPorConcurso: Record<string, string>;
};

// ============================================
// MÓDULO ESTUDO — Fase 4: Resolução de Questões
// ============================================

export type TipoTentativa = 'treino_avulso' | 'simulado_completo' | 'duelo';

export type FiltrosTreino = {
  cargo_id?: string | null;
  topico_ids: string[];
  apenas_erros_anteriores: boolean;
  questao_ids: string[]; // lista já resolvida no momento de iniciar o treino
  /** Desligado por padrão — pedido em 16/set/2026: só
   *  revela certo/errado na hora se o usuário ligar isso ao montar o
   *  treino/simulado. Opcional pra não quebrar tentativas antigas
   *  (tratadas como false/desligado). */
  mostrar_feedback_imediato?: boolean;
};

export type Tentativa = {
  id: string;
  user_id: string;
  tipo: TipoTentativa;
  /** Null = tentativa avulsa, feita a partir do Banco de Questões geral,
   *  sem vínculo com nenhum cargo específico — mesmo padrão de fase_id
   *  nula em Questao. Corrigido em 14/set/2026: antes era obrigatório e
   *  com CASCADE, então excluir o cargo apagava o histórico de tentativas
   *  junto (achado real, não só teórico). */
  cargo_id: string | null;
  fase_id: string | null;
  filtros_aplicados: FiltrosTreino | Record<string, never> | null;
  iniciado_em: string;
  finalizado_em: string | null;
  tempo_total_segundos: number | null;
  tempo_pausado_total_segundos: number;
  created_at: string;
};

export type CreateTentativaInput = {
  tipo: TipoTentativa;
  cargo_id?: string | null;
  fase_id?: string | null;
  filtros_aplicados?: FiltrosTreino | null;
};

export type TentativaResposta = {
  id: string;
  tentativa_id: string;
  questao_id: string;
  resposta_selecionada: string | null;
  correta: boolean | null;
  tempo_gasto_segundos: number | null;
  respondida_em: string | null;
};

export type TentativaPausa = {
  id: string;
  tentativa_id: string;
  pausado_em: string;
  retomado_em: string | null;
};

export type TipoReporteQuestao = 'gabarito_incorreto' | 'erro_digitacao' | 'imagem_quebrada' | 'outro';
export type StatusReporteQuestao = 'pendente' | 'revisado' | 'resolvido';

/** Reporte de erro numa questão — pedido em 16/set/2026,
 *  pra poder avisar quando um gabarito está errado, tem erro de
 *  digitação, imagem quebrada etc, direto na tela de resolver. */
export type QuestaoReporte = {
  id: string;
  questao_id: string;
  owner_id: string;
  tipo: TipoReporteQuestao;
  descricao: string | null;
  status: StatusReporteQuestao;
  /** Pedido em 17/set/2026: quando a questão reportada foi
   *  incorporada do Acervo Compartilhado, guarda o id da questão
   *  ORIGINAL — só pra rotear esse reporte de volta pra quem
   *  compartilhou. */
  questao_origem_id: string | null;
  created_at: string;
};

// ============================================
// IMPORTAR REGRAS DO EDITAL (IA) — 24/set/2026
// ============================================

export type ItemExtraidoEdital = {
  titulo: string;
  modalidade: ModalidadeDiscursiva | null;
  linhas_min: number | null;
  linhas_max: number | null;
  nota_maxima: number | null;
  nota_minima: number | null;
  disciplinas: string[] | null;
  orientacao: string | null;
  item_edital: string | null;
};

export type CriterioExtraidoEdital = { nome: string; descricao: string | null; peso: number | null; grupo: GrupoCriterio | null; item_edital: string | null; item_titulo: string | null };
export type ZeradorExtraidoEdital = { descricao: string; efeito: EfeitoZerador; verificavel_por_ia: boolean; item_edital: string | null };
export type RegraAdicionalExtraida = { titulo: string; conteudo: string | null; item_edital: string | null };

export type RegrasExtraidasEdital = {
  encontrou: boolean;
  observacao?: string | null;
  config?: Partial<Record<string, unknown>> & { formula_nota?: FormulaNota | null };
  referencias?: Record<string, string>;
  itens?: ItemExtraidoEdital[];
  criterios?: CriterioExtraidoEdital[];
  zeradores?: ZeradorExtraidoEdital[];
  eixos?: string[];
  regras_adicionais?: RegraAdicionalExtraida[];
  /** Regras do dia da prova (horários, documentos, materiais) — 24/set/2026. */
  regras_dia_prova?: string | null;
  trecho?: string | null;
};

export type PropostaImportacao = {
  id: string;
  tipo: 'config' | 'item' | 'criterio' | 'zerador' | 'eixos' | 'regra_adicional' | 'regras_dia';
  /** novo = o edital tem e o sistema não; divergente = os dois têm com
   *  valores diferentes; so_no_sistema = cadastrado mas não achado no edital. */
  situacao: 'novo' | 'divergente' | 'so_no_sistema';
  campo?: string;
  atual?: unknown;
  novo?: unknown;
  alvo_id?: string;
  item_edital: string | null;
};

// ============================================
// LOCAIS DE PROVA & ALERTAS — 24/set/2026
// ============================================

export type LocalProva = {
  fase_id: string;
  fase_divulgacao_id: string | null;
  local_nome: string | null;
  endereco: string | null;
  cidade: string | null;
  sala: string | null;
  link_mapa: string | null;
  abertura_portoes: string | null;
  fechamento_portoes: string | null;
  inicio_prova: string | null;
  duracao_minutos: number | null;
  regras_dia: string | null;
  created_at: string;
  updated_at: string;
};

export type SalvarLocalProvaInput = Partial<Omit<LocalProva, 'fase_id' | 'created_at' | 'updated_at'>>;

export type TipoAlertaConcurso = 'atraso' | 'mudanca_local' | 'retificacao' | 'aviso_banca' | 'outro';

export type AlertaConcurso = {
  id: string;
  concurso_id: string;
  fase_id: string | null;
  data_alerta: string;
  tipo: TipoAlertaConcurso;
  titulo: string;
  texto: string | null;
  resolvido: boolean;
  created_at: string;
};

export type CreateAlertaConcursoInput = {
  concurso_id: string;
  fase_id?: string | null;
  data_alerta?: string;
  tipo: TipoAlertaConcurso;
  titulo: string;
  texto?: string | null;
};

// ============================================
// PLANO DE ESTUDOS + ACERVO — 25/set/2026
// ============================================

export type MetodoPlano = 'ciclo' | 'grade' | 'cronograma';
export type DiaSemana = 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab' | 'dom';

export type PlanoEstudo = {
  id: string;
  cargo_id: string;
  metodo: MetodoPlano;
  minutos_por_dia: Record<DiaSemana, number>;
  bloco_minutos: number;
  data_inicio: string;
  data_prova: string | null;
  fase_prova_id: string | null;
  meta_questoes_dia: number | null;
  revisao_24h: boolean;
  revisao_7d: boolean;
  revisao_30d: boolean;
  ponteiro_ciclo: number;
  volta_atual: number;
  ativo: boolean;
  created_at: string;
  updated_at: string;
};

export type PlanoMateria = {
  id: string;
  plano_id: string;
  conteudo_id: string | null;
  nome: string;
  tipo: 'objetiva' | 'discursiva' | 'outra';
  questoes_prova: number | null;
  pontos_prova: number | null;
  dificuldade: number;
  minutos_por_volta: number;
  minutos_ajustado: boolean;
  meta_questoes_bloco: number | null;
  ordem_ciclo: number;
  grupo: string | null;
  topico_atual_id: string | null;
  onde_parei: string | null;
  created_at: string;
};

export type PlanoFase = {
  id: string;
  plano_id: string;
  ordem: number;
  nome: string;
  data_inicio: string;
  data_fim: string;
  foco: string | null;
  meta_acertos_pct: number | null;
  created_at: string;
};

export type TipoMaterial = 'pdf' | 'videoaula' | 'ia' | 'link' | 'imagem' | 'mapa_mental' | 'resumo' | 'livro' | 'outro';

export type MaterialEstudo = {
  id: string;
  owner_id: string;
  cargo_id: string | null;
  conteudo_id: string | null;
  tipo: TipoMaterial;
  titulo: string;
  descricao: string | null;
  url_externa: string | null;
  arquivo_url: string | null;
  arquivo_nome: string | null;
  arquivo_mime: string | null;
  arquivo_tamanho: number | null;
  created_at: string;
};

export type CreateMaterialInput = Omit<MaterialEstudo, 'id' | 'owner_id' | 'created_at'>;

// Sessão de estudo (etapa 3 do Plano) — 25/set/2026
export type TipoSessao = 'teoria' | 'questoes' | 'revisao' | 'lei_seca' | 'discursiva';

export type SessaoEstudo = {
  id: string;
  plano_id: string;
  materia_id: string | null;
  topico_id: string | null;
  tipo: TipoSessao;
  status: 'em_andamento' | 'concluida';
  inicio: string;
  pausado_em: string | null;
  segundos_pausados: number;
  fim: string | null;
  minutos: number | null;
  questoes: number | null;
  acertos: number | null;
  questoes_automaticas: boolean;
  questoes_banco: number | null;
  acertos_banco: number | null;
  questoes_fora: number | null;
  acertos_fora: number | null;
  fonte_questoes: string | null;
  material_ids: string[] | null;
  material_texto: string | null;
  onde_parei: string | null;
  volta: number | null;
  bloco_indice: number | null;
  created_at: string;
};

export type QuestoesResolvidasDia = { topico_id: string; dia: string; total: number; acertos: number; ultima: string };

export type RevisaoEstudo = {
  id: string;
  plano_id: string;
  materia_id: string | null;
  topico_id: string | null;
  sessao_id: string | null;
  tipo: '24h' | '7d' | '30d';
  data_prevista: string;
  feita: boolean;
  feita_em: string | null;
  created_at: string;
};

/** Modelo de avaliação registrado por BANCA (02/out/2026, pedido do
 *  o dono): cada banca aplica regras diferentes conforme certame,
 *  localidade, mês e ano. O Markdown (mesmo formato da tela "Importar
 *  regras da prova") é a fonte da verdade; os demais campos servem pra
 *  busca e pra mostrar o resumo. */
export type ModeloAvaliacao = {
  id: string;
  owner_id: string;
  banca: string;
  nome: string;
  orgao: string | null;
  certame: string | null;
  cargo_referencia: string | null;
  uf: string | null;
  mes: number | null;
  ano: number | null;
  formato_questoes: FormatoQuestoesFase | null;
  formula_nota_final: FormulaNotaFinal | null;
  resumo: string | null;
  markdown: string;
  concurso_origem_id: string | null;
  created_at: string;
  updated_at: string;
};

export type SalvarModeloAvaliacaoInput = Omit<ModeloAvaliacao, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'formato_questoes' | 'formula_nota_final' | 'resumo' | 'orgao' | 'certame' | 'cargo_referencia' | 'uf' | 'mes' | 'ano' | 'concurso_origem_id'> & Partial<Pick<ModeloAvaliacao, 'formato_questoes' | 'formula_nota_final' | 'resumo' | 'orgao' | 'certame' | 'cargo_referencia' | 'uf' | 'mes' | 'ano' | 'concurso_origem_id'>>;
