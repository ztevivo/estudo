-- Estudo · 0002 — estrutura do banco: tabelas, chaves, funções, índices, gatilhos, regras de acesso (RLS),
-- permissões, arquivos (Storage) e a rotina diária de lembretes. Sem nenhum dado.
-- Gerado a partir do banco original e conferido num projeto Supabase vazio.

set check_function_bodies = off;

-- @@SECAO sequencias
create sequence if not exists public.estudo_questao_numero_sequencial_seq as integer start 1 increment 1;

-- @@SECAO tabelas
create table if not exists public.app_config (
  chave text not null,
  valor text not null,
  updated_at timestamp with time zone default now() not null
);
alter table app_config add constraint app_config_pkey PRIMARY KEY (chave);
create table if not exists public.estudo_banco_textos_caligrafia (
  id uuid default gen_random_uuid() not null,
  texto text not null,
  categoria text not null,
  autor text,
  fonte text,
  dificuldade text,
  gerado_por text default 'ia'::text not null,
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_banco_textos_caligrafia add constraint estudo_banco_textos_caligrafia_pkey PRIMARY KEY (id);
alter table estudo_banco_textos_caligrafia add constraint estudo_banco_textos_caligrafia_categoria_check CHECK ((categoria = ANY (ARRAY['exercicio_letras'::text, 'pangrama'::text, 'texto_famoso'::text, 'citacao'::text, 'trecho_literario'::text])));
alter table estudo_banco_textos_caligrafia add constraint estudo_banco_textos_caligrafia_dificuldade_check CHECK ((dificuldade = ANY (ARRAY['iniciante'::text, 'intermediario'::text, 'avancado'::text])));
alter table estudo_banco_textos_caligrafia add constraint estudo_banco_textos_caligrafia_gerado_por_check CHECK ((gerado_por = ANY (ARRAY['manual'::text, 'ia'::text])));
create table if not exists public.estudo_caderno_caligrafia (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  pratica_id uuid,
  origem text default 'manual'::text not null,
  titulo text,
  texto_base text not null,
  pdf_url text,
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  foco_letras text[],
  modo text default 'copiar'::text not null,
  tema_id uuid,
  pontos_chave jsonb,
  tipo_treino text default 'completo'::text not null,
  estilo_letra text default 'forma'::text not null,
  grupo_id uuid,
  proposta text
);
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_pkey PRIMARY KEY (id);
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_estilo_letra_check CHECK ((estilo_letra = ANY (ARRAY['forma'::text, 'cursiva'::text])));
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_modo_check CHECK ((modo = ANY (ARRAY['copiar'::text, 'cobrir'::text])));
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_origem_check CHECK ((origem = ANY (ARRAY['redacao_corrigida'::text, 'manual'::text, 'banco_geral'::text, 'redacao_treino'::text])));
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_tipo_treino_check CHECK ((tipo_treino = ANY (ARRAY['completo'::text, 'aquecimento'::text, 'cobrir_folha'::text, 'copiar_folha'::text, 'simulado'::text, 'cobrir'::text, 'copiar'::text])));
create table if not exists public.estudo_caderno_caligrafia_pratica (
  id uuid default gen_random_uuid() not null,
  caderno_id uuid not null,
  foto_url text not null,
  data_pratica date default CURRENT_DATE not null,
  legibilidade text,
  uniformidade text,
  feedback_geral text,
  nota_atribuida numeric(4,2),
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  letras_atencao text[],
  pontos_fortes jsonb,
  orientacoes jsonb,
  exercicios_sugeridos jsonb
);
alter table estudo_caderno_caligrafia_pratica add constraint estudo_caderno_caligrafia_pratica_pkey PRIMARY KEY (id);
create table if not exists public.estudo_cargo (
  id uuid default gen_random_uuid() not null,
  concurso_id uuid not null,
  nome_cargo text not null,
  vagas_gerais integer,
  vagas_cadastro_reserva integer,
  remuneracao numeric(12,2),
  valor_inscricao numeric(10,2),
  requisitos text,
  created_at timestamp with time zone default now(),
  escolaridade text,
  imagem_url text,
  origem_catalogo_cargo_id uuid
);
alter table estudo_cargo add constraint estudo_cargo_pkey PRIMARY KEY (id);
alter table estudo_cargo add constraint estudo_cargo_escolaridade_check CHECK (((escolaridade IS NULL) OR (escolaridade = ANY (ARRAY['fundamental_incompleto'::text, 'fundamental_completo'::text, 'medio_incompleto'::text, 'medio_completo'::text, 'tecnico'::text, 'superior_incompleto'::text, 'superior_completo'::text, 'pos_graduacao'::text, 'mestrado'::text, 'doutorado'::text]))));
create table if not exists public.estudo_concurso (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  nome text not null,
  orgao text,
  banca text,
  data_publicacao_edital date,
  data_inscricao_inicio date,
  data_inscricao_fim date,
  link_oficial text,
  status_interesse text default 'avaliando'::text not null,
  created_at timestamp with time zone default now(),
  imagem_url text,
  valor_inscricao numeric(10,2),
  data_vencimento_inscricao date,
  inscricao_paga boolean default false not null,
  catalogo_publicado boolean default false not null,
  catalogo_publicado_em timestamp with time zone,
  catalogo_atualizado_em timestamp with time zone,
  origem_catalogo_id uuid,
  origem_catalogo_importado_em timestamp with time zone
);
alter table estudo_concurso add constraint estudo_concurso_pkey PRIMARY KEY (id);
alter table estudo_concurso add constraint estudo_concurso_status_check CHECK ((status_interesse = ANY (ARRAY['avaliando'::text, 'vou_fazer'::text, 'nao_vou_fazer'::text, 'passado'::text])));
create table if not exists public.estudo_concurso_alerta (
  id uuid default gen_random_uuid() not null,
  concurso_id uuid not null,
  fase_id uuid,
  data_alerta date default CURRENT_DATE not null,
  tipo text default 'aviso_banca'::text not null,
  titulo text not null,
  texto text,
  resolvido boolean default false not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_concurso_alerta add constraint estudo_concurso_alerta_pkey PRIMARY KEY (id);
alter table estudo_concurso_alerta add constraint estudo_concurso_alerta_tipo_check CHECK ((tipo = ANY (ARRAY['atraso'::text, 'mudanca_local'::text, 'retificacao'::text, 'aviso_banca'::text, 'outro'::text])));
create table if not exists public.estudo_concurso_edital_versao (
  id uuid default gen_random_uuid() not null,
  concurso_id uuid not null,
  numero_versao integer not null,
  data_publicacao date,
  descricao_mudanca text,
  anexo_url text,
  created_at timestamp with time zone default now()
);
alter table estudo_concurso_edital_versao add constraint estudo_concurso_edital_versao_concurso_id_numero_versao_key UNIQUE (concurso_id, numero_versao);
alter table estudo_concurso_edital_versao add constraint estudo_concurso_edital_versao_pkey PRIMARY KEY (id);
create table if not exists public.estudo_conteudo_compartilhamento (
  id uuid default gen_random_uuid() not null,
  cargo_id uuid not null,
  compartilhado_por uuid not null,
  compartilhado_com uuid not null,
  cargo_nome text not null,
  concurso_nome text not null,
  created_at timestamp with time zone default now()
);
alter table estudo_conteudo_compartilhamento add constraint estudo_conteudo_compartilhamento_cargo_id_compartilhado_com_key UNIQUE (cargo_id, compartilhado_com);
alter table estudo_conteudo_compartilhamento add constraint estudo_conteudo_compartilhamento_pkey PRIMARY KEY (id);
create table if not exists public.estudo_conteudo_programatico (
  id uuid default gen_random_uuid() not null,
  cargo_id uuid,
  parent_id uuid,
  texto text not null,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now(),
  owner_id uuid not null,
  fora_do_edital boolean default false not null,
  grupo text
);
alter table estudo_conteudo_programatico add constraint estudo_conteudo_programatico_pkey PRIMARY KEY (id);
create table if not exists public.estudo_duelo (
  id uuid default gen_random_uuid() not null,
  grupo_id uuid not null,
  desafiante_id uuid not null,
  desafiado_id uuid not null,
  cargo_id uuid not null,
  questao_ids jsonb not null,
  status text default 'pendente'::text not null,
  tentativa_desafiante_id uuid,
  tentativa_desafiado_id uuid,
  vencedor_id uuid,
  created_at timestamp with time zone default now()
);
alter table estudo_duelo add constraint estudo_duelo_pkey PRIMARY KEY (id);
alter table estudo_duelo add constraint estudo_duelo_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'aceito'::text, 'recusado'::text, 'concluido'::text])));
create table if not exists public.estudo_fase (
  id uuid default gen_random_uuid() not null,
  cargo_id uuid not null,
  tipo_fase text not null,
  data_fase date,
  situacao_usuario text default 'aguardando'::text not null,
  resultado_status text,
  nota numeric(6,2),
  classificacao integer,
  created_at timestamp with time zone default now(),
  tipo_prova_cadastrada text,
  tipo_gabarito_cadastrado text,
  tipo_prova_realizada text,
  tipo_gabarito_realizado text,
  ordem integer,
  categoria text default 'prova'::text not null,
  modelo_pagina text default 'questoes'::text not null,
  nota_minima_geral numeric(6,2),
  meta_simulados integer,
  data_inicio date,
  hora_limite text,
  formato_questoes text,
  formula_nota_final text,
  peso_nota_objetiva numeric,
  peso_nota_discursiva numeric,
  minimo_objetiva_valor numeric,
  minimo_objetiva_tipo text,
  anulada_conta_acerto boolean default false not null,
  criterios_desempate text[],
  modelo_avaliacao_id uuid,
  modelo_avaliacao_aplicado_em timestamp with time zone,
  composicao_nota_objetiva text
);
alter table estudo_fase add constraint estudo_fase_pkey PRIMARY KEY (id);
alter table estudo_fase add constraint estudo_fase_categoria_check CHECK ((categoria = ANY (ARRAY['prova'::text, 'administrativa'::text])));
alter table estudo_fase add constraint estudo_fase_composicao_nota_objetiva_check CHECK (((composicao_nota_objetiva IS NULL) OR (composicao_nota_objetiva = ANY (ARRAY['soma'::text, 'media_ponderada'::text]))));
alter table estudo_fase add constraint estudo_fase_formato_questoes_check CHECK (((formato_questoes IS NULL) OR (formato_questoes = ANY (ARRAY['certo_errado'::text, 'multipla_a_e'::text, 'multipla_a_d'::text, 'discursiva'::text]))));
alter table estudo_fase add constraint estudo_fase_formula_nota_final_check CHECK (((formula_nota_final IS NULL) OR (formula_nota_final = ANY (ARRAY['media_ponderada'::text, 'soma_regras'::text, 'soma_objetiva_discursiva'::text, 'media_objetiva_discursiva'::text]))));
alter table estudo_fase add constraint estudo_fase_meta_simulados_check CHECK (((meta_simulados IS NULL) OR (meta_simulados > 0)));
alter table estudo_fase add constraint estudo_fase_minimo_objetiva_tipo_check CHECK (((minimo_objetiva_tipo IS NULL) OR (minimo_objetiva_tipo = ANY (ARRAY['pontos'::text, 'percentual'::text]))));
alter table estudo_fase add constraint estudo_fase_modelo_pagina_check CHECK ((modelo_pagina = ANY (ARRAY['questoes'::text, 'discursiva_temas'::text, 'objetiva_e_discursiva'::text, 'taf'::text, 'psicologica'::text, 'exames_medicos'::text, 'investigacao_social'::text, 'titulos'::text, 'curso_formacao'::text, 'heteroidentificacao'::text, 'nomeacao_posse'::text, 'prova_pratica'::text, 'prazo_administrativo'::text, 'convocacao_resultado'::text, 'generico'::text])));
alter table estudo_fase add constraint estudo_fase_situacao_check CHECK ((situacao_usuario = ANY (ARRAY['aguardando'::text, 'fez_a_prova'::text, 'nao_fez'::text])));
create table if not exists public.estudo_fase_anexo (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  tipo_anexo text not null,
  arquivo_url text not null,
  created_at timestamp with time zone default now()
);
alter table estudo_fase_anexo add constraint estudo_fase_anexo_pkey PRIMARY KEY (id);
alter table estudo_fase_anexo add constraint estudo_fase_anexo_tipo_check CHECK ((tipo_anexo = ANY (ARRAY['prova'::text, 'gabarito_preliminar'::text, 'gabarito_definitivo'::text])));
create table if not exists public.estudo_fase_checklist_item (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  categoria text,
  nome text not null,
  status text default 'pendente'::text not null,
  observacao text,
  data_validade date,
  arquivo_url text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  descricao text,
  local text,
  data_agendada date,
  data_emissao date,
  codigo_validacao text
);
alter table estudo_fase_checklist_item add constraint estudo_fase_checklist_item_pkey PRIMARY KEY (id);
alter table estudo_fase_checklist_item add constraint estudo_fase_checklist_item_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'concluido'::text, 'expirado'::text, 'nao_aplica'::text])));
create table if not exists public.estudo_fase_comprovante (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  nome_arquivo text not null,
  tamanho_bytes bigint,
  arquivo_url text not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_comprovante add constraint estudo_fase_comprovante_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_comunicado (
  fase_id uuid not null,
  tipo text,
  link_publicacao text,
  nota_objetiva_max numeric,
  nota_discursiva numeric,
  nota_discursiva_max numeric,
  vagas integer,
  situacao_resultado text,
  situacao_obs text,
  nota_corte numeric,
  prazo_recurso date,
  prova_data date,
  portao_abre text,
  portao_fecha text,
  inicio_prova text,
  local_nome text,
  local_sala text,
  local_endereco text,
  levar_itens jsonb default '[]'::jsonb not null,
  proibicoes text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  status_convocacao text,
  parecer text,
  parecer_obs text
);
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_pkey PRIMARY KEY (fase_id);
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_parecer_check CHECK ((parecer = ANY (ARRAY['aguardando'::text, 'favoravel'::text, 'desfavoravel'::text, 'recurso_deferido'::text, 'recurso_indeferido'::text])));
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_situacao_resultado_check CHECK ((situacao_resultado = ANY (ARRAY['aprovado'::text, 'eliminado'::text, 'aguardando'::text])));
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_status_convocacao_check CHECK ((status_convocacao = ANY (ARRAY['aguardando'::text, 'convocado'::text, 'compareceu'::text, 'nao_convocado'::text])));
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_tipo_check CHECK ((tipo = ANY (ARRAY['convocacao'::text, 'gabarito'::text, 'resultado_preliminar'::text, 'resultado_definitivo'::text, 'resultado_recurso'::text])));
create table if not exists public.estudo_fase_criterio (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  nome text not null,
  icone text,
  descricao text,
  regra text,
  indice_masculino text,
  indice_feminino text,
  peso_pontos numeric(6,2),
  nota_corte numeric(6,2),
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  item_edital text,
  item_id uuid,
  grupo text,
  peso_origem text,
  genero text,
  tempo_limite text,
  tentativas text,
  bloco text,
  dominado boolean default false not null
);
alter table estudo_fase_criterio add constraint estudo_fase_criterio_pkey PRIMARY KEY (id);
alter table estudo_fase_criterio add constraint estudo_fase_criterio_genero_check CHECK ((genero = ANY (ARRAY['ambos'::text, 'masculino'::text, 'feminino'::text])));
alter table estudo_fase_criterio add constraint estudo_fase_criterio_grupo_check CHECK (((grupo IS NULL) OR (grupo = ANY (ARRAY['conteudo'::text, 'expressao'::text]))));
alter table estudo_fase_criterio add constraint estudo_fase_criterio_peso_origem_check CHECK (((peso_origem IS NULL) OR (peso_origem = ANY (ARRAY['edital'::text, 'suposicao'::text, 'nao_informado'::text]))));
create table if not exists public.estudo_fase_criterio_registro (
  id uuid default gen_random_uuid() not null,
  criterio_id uuid not null,
  data_simulado date not null,
  resultado_obtido text not null,
  atingiu_indice boolean not null,
  observacoes text,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_criterio_registro add constraint estudo_fase_criterio_registro_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_cronograma_temas (
  fase_id uuid not null,
  quantidade_por_semana integer default 3 not null,
  margem_seguranca_ativa boolean default true not null,
  indicacao_manual_tema text,
  ultima_geracao_em timestamp with time zone,
  ativo boolean default true not null,
  created_at timestamp with time zone default now() not null,
  temas_edital text[]
);
alter table estudo_fase_cronograma_temas add constraint estudo_fase_cronograma_temas_pkey PRIMARY KEY (fase_id);
create table if not exists public.estudo_fase_disciplina_curso (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  modulo text,
  nome text not null,
  carga_horaria numeric,
  professor text,
  frequencia numeric,
  nota numeric,
  status text default 'nao_iniciada'::text not null,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_disciplina_curso add constraint estudo_fase_disciplina_curso_pkey PRIMARY KEY (id);
alter table estudo_fase_disciplina_curso add constraint estudo_fase_disciplina_curso_status_check CHECK ((status = ANY (ARRAY['nao_iniciada'::text, 'em_andamento'::text, 'concluida'::text])));
create table if not exists public.estudo_fase_disciplina_resultado (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  disciplina_id uuid not null,
  acertos integer default 0 not null,
  erros integer default 0 not null,
  created_at timestamp with time zone default now()
);
alter table estudo_fase_disciplina_resultado add constraint estudo_fase_disciplina_resultado_fase_id_disciplina_id_key UNIQUE (fase_id, disciplina_id);
alter table estudo_fase_disciplina_resultado add constraint estudo_fase_disciplina_resultado_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_discursiva_config (
  fase_id uuid not null,
  modalidade text default 'redacao'::text not null,
  tipo_texto text,
  estrutura_exigida text[],
  quantidade_textos integer default 1 not null,
  linhas_min integer,
  linhas_max integer,
  efeito_linhas_fora text default 'nao_informado'::text not null,
  penalidade_linhas_texto text,
  linhas_definidas_no_caderno boolean default false not null,
  nota_maxima numeric,
  nota_minima numeric,
  nota_minima_tipo text default 'pontos'::text not null,
  barreira_posicao_max integer,
  barreira_texto text,
  duracao_minutos integer,
  tempo_compartilhado boolean default false not null,
  manuscrita boolean default true not null,
  instrumento text,
  rascunho_conta boolean default false not null,
  peso_nota_final_texto text,
  recurso_texto text,
  trecho_edital text,
  referencias_edital jsonb default '{}'::jsonb not null,
  formula_nota text default 'soma_criterios'::text not null,
  formula_texto text,
  desconto_por_erro numeric,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  edital_lido_em timestamp with time zone
);
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_pkey PRIMARY KEY (fase_id);
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_efeito_linhas_fora_check CHECK ((efeito_linhas_fora = ANY (ARRAY['zera'::text, 'desconta'::text, 'sem_efeito'::text, 'nao_informado'::text])));
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_formula_nota_check CHECK ((formula_nota = ANY (ARRAY['soma_criterios'::text, 'cebraspe_nc_ne'::text, 'media_itens'::text, 'personalizada'::text])));
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_modalidade_check CHECK ((modalidade = ANY (ARRAY['redacao'::text, 'questao_discursiva'::text, 'caso_concreto'::text, 'peca'::text, 'estudo_caso'::text])));
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_nota_minima_tipo_check CHECK ((nota_minima_tipo = ANY (ARRAY['pontos'::text, 'percentual'::text])));
create table if not exists public.estudo_fase_discursiva_guia (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  item_id uuid,
  tipo text not null,
  titulo text not null,
  conteudo text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_discursiva_guia add constraint estudo_fase_discursiva_guia_pkey PRIMARY KEY (id);
alter table estudo_fase_discursiva_guia add constraint estudo_fase_discursiva_guia_tipo_check CHECK ((tipo = ANY (ARRAY['estrutura'::text, 'repertorio'::text, 'modelo_referencia'::text, 'orientacao_banca'::text, 'conteudo'::text, 'regra_adicional'::text])));
create table if not exists public.estudo_fase_discursiva_item (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  titulo text not null,
  modalidade text,
  tipo_texto text,
  estrutura_exigida text[],
  linhas_min integer,
  linhas_max integer,
  efeito_linhas_fora text,
  nota_maxima numeric,
  nota_minima numeric,
  disciplinas text[],
  orientacao text,
  item_edital text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_discursiva_item add constraint estudo_fase_discursiva_item_pkey PRIMARY KEY (id);
alter table estudo_fase_discursiva_item add constraint estudo_fase_discursiva_item_efeito_linhas_fora_check CHECK (((efeito_linhas_fora IS NULL) OR (efeito_linhas_fora = ANY (ARRAY['zera'::text, 'desconta'::text, 'sem_efeito'::text, 'nao_informado'::text]))));
alter table estudo_fase_discursiva_item add constraint estudo_fase_discursiva_item_modalidade_check CHECK (((modalidade IS NULL) OR (modalidade = ANY (ARRAY['redacao'::text, 'questao_discursiva'::text, 'caso_concreto'::text, 'peca'::text, 'estudo_caso'::text]))));
create table if not exists public.estudo_fase_discursiva_zerador (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  item_id uuid,
  descricao text not null,
  efeito text default 'zera'::text not null,
  verificavel_por_ia boolean default true not null,
  item_edital text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_discursiva_zerador add constraint estudo_fase_discursiva_zerador_pkey PRIMARY KEY (id);
alter table estudo_fase_discursiva_zerador add constraint estudo_fase_discursiva_zerador_efeito_check CHECK ((efeito = ANY (ARRAY['zera'::text, 'desconta'::text, 'elimina'::text])));
create table if not exists public.estudo_fase_etapa_config (
  fase_id uuid not null,
  carater text,
  aviso_edital text,
  data_entrega date,
  validade_dias integer,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  modelo_url text,
  regulacao text,
  recurso_info text,
  textos jsonb default '{}'::jsonb not null
);
alter table estudo_fase_etapa_config add constraint estudo_fase_etapa_config_pkey PRIMARY KEY (fase_id);
alter table estudo_fase_etapa_config add constraint estudo_fase_etapa_config_carater_check CHECK ((carater = ANY (ARRAY['eliminatorio'::text, 'classificatorio'::text, 'eliminatorio_classificatorio'::text])));
alter table estudo_fase_etapa_config add constraint estudo_fase_etapa_config_validade_dias_check CHECK (((validade_dias IS NULL) OR (validade_dias > 0)));
create table if not exists public.estudo_fase_lembrete (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  user_id uuid default auth.uid() not null,
  dias_antes integer not null,
  ativo boolean default true not null,
  canal_app boolean default true not null,
  canal_email boolean default true not null,
  ultimo_envio date,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_lembrete add constraint estudo_fase_lembrete_fase_id_user_id_dias_antes_key UNIQUE (fase_id, user_id, dias_antes);
alter table estudo_fase_lembrete add constraint estudo_fase_lembrete_pkey PRIMARY KEY (id);
alter table estudo_fase_lembrete add constraint estudo_fase_lembrete_dias_antes_check CHECK (((dias_antes >= 0) AND (dias_antes <= 90)));
create table if not exists public.estudo_fase_passo (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  texto text not null,
  data_limite date,
  concluido_em date,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  descricao text
);
alter table estudo_fase_passo add constraint estudo_fase_passo_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_penalidade (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  tipo text default 'desconto'::text not null,
  descricao text not null,
  pontos numeric,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_penalidade add constraint estudo_fase_penalidade_pkey PRIMARY KEY (id);
alter table estudo_fase_penalidade add constraint estudo_fase_penalidade_tipo_check CHECK ((tipo = ANY (ARRAY['desconto'::text, 'eliminacao'::text])));
create table if not exists public.estudo_fase_psico_item (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  tipo text not null,
  nome text not null,
  dimensao text,
  descricao text,
  criterio text,
  recomendacao text,
  instrumento text,
  realizado boolean default false not null,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_psico_item add constraint estudo_fase_psico_item_pkey PRIMARY KEY (id);
alter table estudo_fase_psico_item add constraint estudo_fase_psico_item_tipo_check CHECK ((tipo = ANY (ARRAY['aptidao'::text, 'contraindicacao'::text, 'bateria'::text])));
create table if not exists public.estudo_fase_recurso (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  item text not null,
  argumento text,
  data_protocolo date,
  situacao text default 'protocolado'::text not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_recurso add constraint estudo_fase_recurso_pkey PRIMARY KEY (id);
alter table estudo_fase_recurso add constraint estudo_fase_recurso_situacao_check CHECK ((situacao = ANY (ARRAY['rascunho'::text, 'protocolado'::text, 'deferido'::text, 'indeferido'::text])));
create table if not exists public.estudo_fase_regra_aprovacao (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  nome text not null,
  peso numeric(5,2) default 1 not null,
  questoes_previstas integer,
  pontos_por_acerto numeric(5,2) default 1 not null,
  pontos_desconto_por_erro numeric(5,2) default 0 not null,
  minimo_acertos integer,
  minimo_percentual numeric(5,2),
  clausula_livre text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  minimo_pontos numeric
);
alter table estudo_fase_regra_aprovacao add constraint estudo_fase_regra_aprovacao_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_regra_materia (
  regra_id uuid not null,
  materia_id uuid not null
);
alter table estudo_fase_regra_materia add constraint estudo_fase_regra_materia_pkey PRIMARY KEY (regra_id, materia_id);
create table if not exists public.estudo_fase_simulado_pratico (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  data date default CURRENT_DATE not null,
  tempo text,
  faltas integer default 0 not null,
  modulo text,
  pontos numeric,
  total numeric,
  aprovado boolean,
  observacoes text,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_simulado_pratico add constraint estudo_fase_simulado_pratico_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_taf_config (
  fase_id uuid not null,
  carater text,
  vestimenta text,
  atestado text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
alter table estudo_fase_taf_config add constraint estudo_fase_taf_config_pkey PRIMARY KEY (fase_id);
alter table estudo_fase_taf_config add constraint estudo_fase_taf_config_carater_check CHECK ((carater = ANY (ARRAY['eliminatorio'::text, 'classificatorio'::text, 'eliminatorio_classificatorio'::text])));
create table if not exists public.estudo_fase_tema (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  titulo text not null,
  area text,
  observacao text,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null,
  origem text default 'manual'::text not null,
  margem_seguranca boolean default false not null,
  contexto_ia text,
  fontes_ia jsonb,
  gerado_em timestamp with time zone,
  aceito boolean default false not null,
  espelho_url text,
  espelho_texto text,
  item_id uuid,
  enunciado text
);
alter table estudo_fase_tema add constraint estudo_fase_tema_pkey PRIMARY KEY (id);
alter table estudo_fase_tema add constraint estudo_fase_tema_origem_check CHECK ((origem = ANY (ARRAY['manual'::text, 'ia'::text])));
create table if not exists public.estudo_fase_tema_pratica (
  id uuid default gen_random_uuid() not null,
  tema_id uuid not null,
  data_pratica date not null,
  tempo_gasto_minutos integer,
  nota_atribuida numeric(4,2),
  observacoes text,
  created_at timestamp with time zone default now() not null,
  texto_redacao text,
  status text default 'concluida'::text not null,
  linhas_folha integer,
  fotos_folha text[],
  legibilidade_folha text,
  palavras_ilegiveis integer
);
alter table estudo_fase_tema_pratica add constraint estudo_fase_tema_pratica_pkey PRIMARY KEY (id);
alter table estudo_fase_tema_pratica add constraint estudo_fase_tema_pratica_status_check CHECK ((status = ANY (ARRAY['rascunho'::text, 'concluida'::text])));
create table if not exists public.estudo_fase_tema_redacao_modelo (
  id uuid default gen_random_uuid() not null,
  tema_id uuid not null,
  texto text not null,
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_tema_redacao_modelo add constraint estudo_fase_tema_redacao_modelo_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_titulo_categoria (
  id uuid default gen_random_uuid() not null,
  fase_id uuid not null,
  nome text not null,
  alinea text,
  valor_unitario numeric(6,2) default 0 not null,
  teto_maximo numeric(6,2) default 0 not null,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_titulo_categoria add constraint estudo_fase_titulo_categoria_pkey PRIMARY KEY (id);
create table if not exists public.estudo_fase_titulo_documento (
  id uuid default gen_random_uuid() not null,
  categoria_id uuid not null,
  nome text not null,
  instituicao text,
  data_conclusao date,
  pontos_atribuidos numeric(6,2),
  status text default 'pendente'::text not null,
  anexo_url text,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fase_titulo_documento add constraint estudo_fase_titulo_documento_pkey PRIMARY KEY (id);
alter table estudo_fase_titulo_documento add constraint estudo_fase_titulo_documento_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'homologado'::text, 'indeferido'::text])));
create table if not exists public.estudo_fic_registro (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  secao text not null,
  titulo text not null,
  detalhe text,
  periodo text,
  confirmado boolean default false not null,
  ordem integer default 0 not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_fic_registro add constraint estudo_fic_registro_pkey PRIMARY KEY (id);
alter table estudo_fic_registro add constraint estudo_fic_registro_secao_check CHECK ((secao = ANY (ARRAY['residencia'::text, 'profissional'::text, 'veiculo'::text, 'referencia'::text])));
create table if not exists public.estudo_grupo (
  id uuid default gen_random_uuid() not null,
  nome text not null,
  criado_por uuid not null,
  created_at timestamp with time zone default now()
);
alter table estudo_grupo add constraint estudo_grupo_pkey PRIMARY KEY (id);
create table if not exists public.estudo_grupo_membro (
  id uuid default gen_random_uuid() not null,
  grupo_id uuid not null,
  user_id uuid not null,
  status text default 'pendente'::text not null,
  created_at timestamp with time zone default now()
);
alter table estudo_grupo_membro add constraint estudo_grupo_membro_grupo_id_user_id_key UNIQUE (grupo_id, user_id);
alter table estudo_grupo_membro add constraint estudo_grupo_membro_pkey PRIMARY KEY (id);
alter table estudo_grupo_membro add constraint estudo_grupo_membro_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'aceito'::text])));
create table if not exists public.estudo_ia_chamada_log (
  id uuid default gen_random_uuid() not null,
  rota text not null,
  tipo_dado text,
  modelo text,
  status integer,
  com_busca boolean default false not null,
  quota_id text,
  retry_segundos integer,
  mensagem text,
  created_at timestamp with time zone default now() not null
);
alter table estudo_ia_chamada_log add constraint estudo_ia_chamada_log_pkey PRIMARY KEY (id);
create table if not exists public.estudo_local_prova (
  fase_id uuid not null,
  fase_divulgacao_id uuid,
  local_nome text,
  endereco text,
  cidade text,
  sala text,
  link_mapa text,
  abertura_portoes text,
  fechamento_portoes text,
  inicio_prova text,
  duracao_minutos integer,
  regras_dia text,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
alter table estudo_local_prova add constraint estudo_local_prova_pkey PRIMARY KEY (fase_id);
create table if not exists public.estudo_material (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  cargo_id uuid,
  conteudo_id uuid,
  tipo text default 'pdf'::text not null,
  titulo text not null,
  descricao text,
  url_externa text,
  arquivo_url text,
  arquivo_nome text,
  arquivo_mime text,
  arquivo_tamanho bigint,
  created_at timestamp with time zone default now() not null
);
alter table estudo_material add constraint estudo_material_pkey PRIMARY KEY (id);
alter table estudo_material add constraint estudo_material_tipo_check CHECK ((tipo = ANY (ARRAY['pdf'::text, 'videoaula'::text, 'ia'::text, 'link'::text, 'imagem'::text, 'mapa_mental'::text, 'resumo'::text, 'livro'::text, 'outro'::text])));
create table if not exists public.estudo_modelo_avaliacao (
  id uuid default gen_random_uuid() not null,
  owner_id uuid default auth.uid() not null,
  banca text not null,
  nome text not null,
  orgao text,
  certame text,
  cargo_referencia text,
  uf text,
  mes integer,
  ano integer,
  formato_questoes text,
  formula_nota_final text,
  resumo text,
  markdown text not null,
  concurso_origem_id uuid,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  publico boolean default false not null
);
alter table estudo_modelo_avaliacao add constraint estudo_modelo_avaliacao_pkey PRIMARY KEY (id);
alter table estudo_modelo_avaliacao add constraint estudo_modelo_avaliacao_ano_check CHECK (((ano IS NULL) OR ((ano >= 1990) AND (ano <= 2100))));
alter table estudo_modelo_avaliacao add constraint estudo_modelo_avaliacao_mes_check CHECK (((mes IS NULL) OR ((mes >= 1) AND (mes <= 12))));
create table if not exists public.estudo_plano (
  id uuid default gen_random_uuid() not null,
  cargo_id uuid not null,
  metodo text default 'ciclo'::text not null,
  minutos_por_dia jsonb default '{"dom": 0, "qua": 0, "qui": 0, "sab": 0, "seg": 0, "sex": 0, "ter": 0}'::jsonb not null,
  bloco_minutos integer default 60 not null,
  data_inicio date default CURRENT_DATE not null,
  data_prova date,
  fase_prova_id uuid,
  meta_questoes_dia integer,
  revisao_24h boolean default true not null,
  revisao_7d boolean default true not null,
  revisao_30d boolean default true not null,
  ponteiro_ciclo integer default 0 not null,
  volta_atual integer default 1 not null,
  ativo boolean default true not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);
alter table estudo_plano add constraint estudo_plano_pkey PRIMARY KEY (id);
alter table estudo_plano add constraint estudo_plano_bloco_minutos_check CHECK (((bloco_minutos >= 15) AND (bloco_minutos <= 240)));
alter table estudo_plano add constraint estudo_plano_metodo_check CHECK ((metodo = ANY (ARRAY['ciclo'::text, 'grade'::text, 'cronograma'::text])));
create table if not exists public.estudo_plano_fase (
  id uuid default gen_random_uuid() not null,
  plano_id uuid not null,
  ordem integer default 0 not null,
  nome text not null,
  data_inicio date not null,
  data_fim date not null,
  foco text,
  meta_acertos_pct integer,
  created_at timestamp with time zone default now() not null
);
alter table estudo_plano_fase add constraint estudo_plano_fase_pkey PRIMARY KEY (id);
alter table estudo_plano_fase add constraint estudo_plano_fase_meta_acertos_pct_check CHECK (((meta_acertos_pct IS NULL) OR ((meta_acertos_pct >= 0) AND (meta_acertos_pct <= 100))));
create table if not exists public.estudo_plano_materia (
  id uuid default gen_random_uuid() not null,
  plano_id uuid not null,
  conteudo_id uuid,
  nome text not null,
  tipo text default 'objetiva'::text not null,
  questoes_prova numeric,
  pontos_prova numeric,
  dificuldade integer default 3 not null,
  minutos_por_volta integer default 60 not null,
  minutos_ajustado boolean default false not null,
  meta_questoes_bloco integer,
  ordem_ciclo integer default 0 not null,
  grupo text,
  topico_atual_id uuid,
  onde_parei text,
  created_at timestamp with time zone default now() not null
);
alter table estudo_plano_materia add constraint estudo_plano_materia_pkey PRIMARY KEY (id);
alter table estudo_plano_materia add constraint estudo_plano_materia_dificuldade_check CHECK (((dificuldade >= 1) AND (dificuldade <= 5)));
alter table estudo_plano_materia add constraint estudo_plano_materia_tipo_check CHECK ((tipo = ANY (ARRAY['objetiva'::text, 'discursiva'::text, 'outra'::text])));
create table if not exists public.estudo_pratica_correcao_ia (
  id uuid default gen_random_uuid() not null,
  pratica_id uuid not null,
  erros_identificados jsonb,
  opiniao_geral text,
  assuntos_revisao jsonb,
  links_sugeridos jsonb,
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  regras_aplicadas boolean default false not null,
  notas_criterios jsonb,
  zeradores_detectados jsonb,
  analise_linhas text,
  analise_estrutura text,
  nota_estimada numeric,
  nota_maxima numeric,
  aprovado boolean,
  pesos_supostos boolean default false not null,
  numero_erros_linguisticos integer,
  calculo_nota text
);
alter table estudo_pratica_correcao_ia add constraint estudo_pratica_correcao_ia_pkey PRIMARY KEY (id);
create table if not exists public.estudo_pratica_correcao_mentor (
  id uuid default gen_random_uuid() not null,
  pratica_id uuid not null,
  tipo_orientacao text,
  anexo_url text,
  observacoes_mentor text,
  created_at timestamp with time zone default now() not null,
  nota_mentor numeric
);
alter table estudo_pratica_correcao_mentor add constraint estudo_pratica_correcao_mentor_pkey PRIMARY KEY (id);
create table if not exists public.estudo_pratica_correcao_mentor_analise_ia (
  id uuid default gen_random_uuid() not null,
  correcao_mentor_id uuid not null,
  concordancias jsonb,
  discordancias jsonb,
  pontos_adicionais text,
  opiniao_geral text,
  gerado_em timestamp with time zone default now() not null,
  created_at timestamp with time zone default now() not null,
  correcao_ia_id uuid,
  alinhamento text,
  avaliacao_mentor text,
  orientacoes_certas jsonb,
  orientacoes_questionaveis jsonb,
  comparacao_criterios jsonb,
  nota_ia_original numeric,
  nota_mentor numeric,
  nota_reavaliada numeric,
  nota_maxima numeric,
  calculo_reavaliado text
);
alter table estudo_pratica_correcao_mentor_analise_ia add constraint estudo_pratica_correcao_mentor_analise_ia_pkey PRIMARY KEY (id);
alter table estudo_pratica_correcao_mentor_analise_ia add constraint estudo_pratica_correcao_mentor_analise_ia_alinhamento_check CHECK (((alinhamento IS NULL) OR (alinhamento = ANY (ARRAY['alinhado'::text, 'parcial'::text, 'divergente'::text]))));
create table if not exists public.estudo_questao (
  id uuid default gen_random_uuid() not null,
  fase_id uuid,
  numero_na_prova integer,
  tipo text not null,
  enunciado text not null,
  gabarito_comentado text,
  situacao text default 'vigente'::text not null,
  created_at timestamp with time zone default now(),
  texto_apoio text,
  ativo boolean default true not null,
  owner_id uuid not null,
  numero_sequencial integer default nextval('estudo_questao_numero_sequencial_seq'::regclass) not null,
  compartilhada boolean default false not null,
  origem_questao_id uuid
);
alter table estudo_questao add constraint estudo_questao_pkey PRIMARY KEY (id);
alter table estudo_questao add constraint estudo_questao_situacao_check CHECK ((situacao = ANY (ARRAY['vigente'::text, 'anulada'::text])));
alter table estudo_questao add constraint estudo_questao_tipo_check CHECK ((tipo = ANY (ARRAY['multipla_escolha'::text, 'certo_errado'::text, 'discursiva'::text])));
create table if not exists public.estudo_questao_alternativa (
  id uuid default gen_random_uuid() not null,
  questao_id uuid not null,
  letra text not null,
  texto text not null,
  correta boolean default false not null,
  created_at timestamp with time zone default now()
);
alter table estudo_questao_alternativa add constraint estudo_questao_alternativa_pkey PRIMARY KEY (id);
create table if not exists public.estudo_questao_compartilhamento_direcionado (
  id uuid default gen_random_uuid() not null,
  questao_id uuid not null,
  remetente_id uuid not null,
  destinatario_id uuid not null,
  created_at timestamp with time zone default now() not null
);
alter table estudo_questao_compartilhamento_direcionado add constraint estudo_questao_compartilhamento__questao_id_destinatario_id_key UNIQUE (questao_id, destinatario_id);
alter table estudo_questao_compartilhamento_direcionado add constraint estudo_questao_compartilhamento_direcionado_pkey PRIMARY KEY (id);
create table if not exists public.estudo_questao_gabarito_historico (
  id uuid default gen_random_uuid() not null,
  questao_id uuid not null,
  tipo_evento text not null,
  gabarito_anterior text,
  gabarito_novo text,
  data_evento date,
  observacao text,
  created_at timestamp with time zone default now()
);
alter table estudo_questao_gabarito_historico add constraint estudo_questao_gabarito_historico_pkey PRIMARY KEY (id);
alter table estudo_questao_gabarito_historico add constraint estudo_questao_gabarito_historico_tipo_check CHECK ((tipo_evento = ANY (ARRAY['gabarito_alterado'::text, 'anulada'::text])));
create table if not exists public.estudo_questao_reporte (
  id uuid default gen_random_uuid() not null,
  questao_id uuid not null,
  owner_id uuid not null,
  tipo text not null,
  descricao text,
  status text default 'pendente'::text not null,
  created_at timestamp with time zone default now() not null,
  questao_origem_id uuid
);
alter table estudo_questao_reporte add constraint estudo_questao_reporte_pkey PRIMARY KEY (id);
alter table estudo_questao_reporte add constraint estudo_questao_reporte_status_check CHECK ((status = ANY (ARRAY['pendente'::text, 'revisado'::text, 'resolvido'::text])));
alter table estudo_questao_reporte add constraint estudo_questao_reporte_tipo_check CHECK ((tipo = ANY (ARRAY['gabarito_incorreto'::text, 'erro_digitacao'::text, 'imagem_quebrada'::text, 'outro'::text])));
create table if not exists public.estudo_questao_resposta_real (
  id uuid default gen_random_uuid() not null,
  questao_id uuid not null,
  resposta_marcada text not null,
  correta boolean,
  created_at timestamp with time zone default now()
);
alter table estudo_questao_resposta_real add constraint estudo_questao_resposta_real_questao_id_key UNIQUE (questao_id);
alter table estudo_questao_resposta_real add constraint estudo_questao_resposta_real_pkey PRIMARY KEY (id);
create table if not exists public.estudo_questao_topico (
  questao_id uuid not null,
  topico_id uuid not null
);
alter table estudo_questao_topico add constraint estudo_questao_topico_pkey PRIMARY KEY (questao_id, topico_id);
create table if not exists public.estudo_revisao (
  id uuid default gen_random_uuid() not null,
  plano_id uuid not null,
  materia_id uuid,
  topico_id uuid,
  sessao_id uuid,
  tipo text not null,
  data_prevista date not null,
  feita boolean default false not null,
  feita_em timestamp with time zone,
  created_at timestamp with time zone default now() not null
);
alter table estudo_revisao add constraint estudo_revisao_pkey PRIMARY KEY (id);
alter table estudo_revisao add constraint estudo_revisao_tipo_check CHECK ((tipo = ANY (ARRAY['24h'::text, '7d'::text, '30d'::text])));
create table if not exists public.estudo_sessao (
  id uuid default gen_random_uuid() not null,
  plano_id uuid not null,
  materia_id uuid,
  topico_id uuid,
  tipo text default 'teoria'::text not null,
  status text default 'em_andamento'::text not null,
  inicio timestamp with time zone default now() not null,
  pausado_em timestamp with time zone,
  segundos_pausados integer default 0 not null,
  fim timestamp with time zone,
  minutos integer,
  questoes integer,
  acertos integer,
  questoes_automaticas boolean default false not null,
  material_ids uuid[],
  material_texto text,
  onde_parei text,
  created_at timestamp with time zone default now() not null,
  volta integer,
  bloco_indice integer,
  questoes_banco integer,
  acertos_banco integer,
  questoes_fora integer,
  acertos_fora integer,
  fonte_questoes text
);
alter table estudo_sessao add constraint estudo_sessao_pkey PRIMARY KEY (id);
alter table estudo_sessao add constraint estudo_sessao_status_check CHECK ((status = ANY (ARRAY['em_andamento'::text, 'concluida'::text])));
alter table estudo_sessao add constraint estudo_sessao_tipo_check CHECK ((tipo = ANY (ARRAY['teoria'::text, 'questoes'::text, 'revisao'::text, 'lei_seca'::text, 'discursiva'::text])));
create table if not exists public.estudo_tentativa (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  tipo text not null,
  cargo_id uuid,
  fase_id uuid,
  filtros_aplicados jsonb,
  iniciado_em timestamp with time zone default now() not null,
  finalizado_em timestamp with time zone,
  tempo_total_segundos integer,
  tempo_pausado_total_segundos integer default 0 not null,
  created_at timestamp with time zone default now()
);
alter table estudo_tentativa add constraint estudo_tentativa_pkey PRIMARY KEY (id);
alter table estudo_tentativa add constraint estudo_tentativa_tipo_check CHECK ((tipo = ANY (ARRAY['treino_avulso'::text, 'simulado_completo'::text, 'duelo'::text])));
create table if not exists public.estudo_tentativa_pausa (
  id uuid default gen_random_uuid() not null,
  tentativa_id uuid not null,
  pausado_em timestamp with time zone default now() not null,
  retomado_em timestamp with time zone
);
alter table estudo_tentativa_pausa add constraint estudo_tentativa_pausa_pkey PRIMARY KEY (id);
create table if not exists public.estudo_tentativa_resposta (
  id uuid default gen_random_uuid() not null,
  tentativa_id uuid not null,
  questao_id uuid not null,
  resposta_selecionada text,
  correta boolean,
  tempo_gasto_segundos integer,
  respondida_em timestamp with time zone,
  created_at timestamp with time zone default now()
);
alter table estudo_tentativa_resposta add constraint estudo_tentativa_resposta_tentativa_id_questao_id_key UNIQUE (tentativa_id, questao_id);
alter table estudo_tentativa_resposta add constraint estudo_tentativa_resposta_pkey PRIMARY KEY (id);
create table if not exists public.notif_preferencias (
  user_id uuid not null,
  chave text not null,
  email boolean default true not null,
  modo text default 'imediato'::text not null,
  updated_at timestamp with time zone default now() not null,
  telegram boolean default true not null
);
alter table notif_preferencias add constraint notif_preferencias_pkey PRIMARY KEY (user_id, chave);
alter table notif_preferencias add constraint notif_preferencias_modo_check CHECK ((modo = ANY (ARRAY['imediato'::text, 'resumo'::text])));
create table if not exists public.notification_queue (
  id uuid default gen_random_uuid() not null,
  type text not null,
  recipient_email text not null,
  payload jsonb,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now(),
  sent_at timestamp with time zone,
  erro text,
  chave text,
  user_id uuid,
  telegram_status text,
  telegram_erro text
);
alter table notification_queue add constraint notification_queue_pkey PRIMARY KEY (id);
create table if not exists public.profiles (
  id uuid not null,
  display_name text,
  role text default 'user'::text not null,
  plan text default 'free'::text not null,
  plan_status text default 'active'::text not null,
  created_at timestamp with time zone default now(),
  avatar_url text,
  notify_contributions boolean default true not null,
  notify_goal_reminders boolean default true not null,
  notify_tips boolean default false not null,
  email text
);
alter table profiles add constraint profiles_pkey PRIMARY KEY (id);
create table if not exists public.user_notifications (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  type text not null,
  title text not null,
  body text,
  link text,
  read boolean default false not null,
  created_at timestamp with time zone default now()
);
alter table user_notifications add constraint user_notifications_pkey PRIMARY KEY (id);

-- @@SECAO chaves_estrangeiras
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_pratica_id_fkey FOREIGN KEY (pratica_id) REFERENCES estudo_fase_tema_pratica(id) ON DELETE SET NULL;
alter table estudo_caderno_caligrafia add constraint estudo_caderno_caligrafia_tema_id_fkey FOREIGN KEY (tema_id) REFERENCES estudo_fase_tema(id) ON DELETE SET NULL;
alter table estudo_caderno_caligrafia_pratica add constraint estudo_caderno_caligrafia_pratica_caderno_id_fkey FOREIGN KEY (caderno_id) REFERENCES estudo_caderno_caligrafia(id) ON DELETE CASCADE;
alter table estudo_cargo add constraint estudo_cargo_concurso_id_fkey FOREIGN KEY (concurso_id) REFERENCES estudo_concurso(id) ON DELETE CASCADE;
alter table estudo_cargo add constraint estudo_cargo_origem_catalogo_cargo_id_fkey FOREIGN KEY (origem_catalogo_cargo_id) REFERENCES estudo_cargo(id) ON DELETE SET NULL;
alter table estudo_concurso add constraint estudo_concurso_origem_catalogo_id_fkey FOREIGN KEY (origem_catalogo_id) REFERENCES estudo_concurso(id) ON DELETE SET NULL;
alter table estudo_concurso add constraint estudo_concurso_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_concurso_alerta add constraint estudo_concurso_alerta_concurso_id_fkey FOREIGN KEY (concurso_id) REFERENCES estudo_concurso(id) ON DELETE CASCADE;
alter table estudo_concurso_alerta add constraint estudo_concurso_alerta_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE SET NULL;
alter table estudo_concurso_edital_versao add constraint estudo_concurso_edital_versao_concurso_id_fkey FOREIGN KEY (concurso_id) REFERENCES estudo_concurso(id) ON DELETE CASCADE;
alter table estudo_conteudo_compartilhamento add constraint estudo_conteudo_compartilhamento_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE CASCADE;
alter table estudo_conteudo_compartilhamento add constraint estudo_conteudo_compartilhamento_compartilhado_com_fkey FOREIGN KEY (compartilhado_com) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_conteudo_compartilhamento add constraint estudo_conteudo_compartilhamento_compartilhado_por_fkey FOREIGN KEY (compartilhado_por) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_conteudo_programatico add constraint estudo_conteudo_programatico_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE SET NULL;
alter table estudo_conteudo_programatico add constraint estudo_conteudo_programatico_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE CASCADE;
alter table estudo_duelo add constraint estudo_duelo_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE CASCADE;
alter table estudo_duelo add constraint estudo_duelo_desafiado_id_fkey FOREIGN KEY (desafiado_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_duelo add constraint estudo_duelo_desafiante_id_fkey FOREIGN KEY (desafiante_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_duelo add constraint estudo_duelo_grupo_id_fkey FOREIGN KEY (grupo_id) REFERENCES estudo_grupo(id) ON DELETE CASCADE;
alter table estudo_duelo add constraint estudo_duelo_tentativa_desafiado_id_fkey FOREIGN KEY (tentativa_desafiado_id) REFERENCES estudo_tentativa(id) ON DELETE SET NULL;
alter table estudo_duelo add constraint estudo_duelo_tentativa_desafiante_id_fkey FOREIGN KEY (tentativa_desafiante_id) REFERENCES estudo_tentativa(id) ON DELETE SET NULL;
alter table estudo_duelo add constraint estudo_duelo_vencedor_id_fkey FOREIGN KEY (vencedor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table estudo_fase add constraint estudo_fase_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE CASCADE;
alter table estudo_fase add constraint estudo_fase_modelo_avaliacao_id_fkey FOREIGN KEY (modelo_avaliacao_id) REFERENCES estudo_modelo_avaliacao(id) ON DELETE SET NULL;
alter table estudo_fase_anexo add constraint estudo_fase_anexo_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_checklist_item add constraint estudo_fase_checklist_item_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_comprovante add constraint estudo_fase_comprovante_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_comunicado add constraint estudo_fase_comunicado_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_criterio add constraint estudo_fase_criterio_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_criterio add constraint estudo_fase_criterio_item_id_fkey FOREIGN KEY (item_id) REFERENCES estudo_fase_discursiva_item(id) ON DELETE CASCADE;
alter table estudo_fase_criterio_registro add constraint estudo_fase_criterio_registro_criterio_id_fkey FOREIGN KEY (criterio_id) REFERENCES estudo_fase_criterio(id) ON DELETE CASCADE;
alter table estudo_fase_cronograma_temas add constraint estudo_fase_cronograma_temas_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_disciplina_curso add constraint estudo_fase_disciplina_curso_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_disciplina_resultado add constraint estudo_fase_disciplina_resultado_disciplina_id_fkey FOREIGN KEY (disciplina_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE CASCADE;
alter table estudo_fase_disciplina_resultado add constraint estudo_fase_disciplina_resultado_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_config add constraint estudo_fase_discursiva_config_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_guia add constraint estudo_fase_discursiva_guia_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_guia add constraint estudo_fase_discursiva_guia_item_id_fkey FOREIGN KEY (item_id) REFERENCES estudo_fase_discursiva_item(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_item add constraint estudo_fase_discursiva_item_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_zerador add constraint estudo_fase_discursiva_zerador_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_discursiva_zerador add constraint estudo_fase_discursiva_zerador_item_id_fkey FOREIGN KEY (item_id) REFERENCES estudo_fase_discursiva_item(id) ON DELETE CASCADE;
alter table estudo_fase_etapa_config add constraint estudo_fase_etapa_config_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_lembrete add constraint estudo_fase_lembrete_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_lembrete add constraint estudo_fase_lembrete_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_fase_passo add constraint estudo_fase_passo_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_penalidade add constraint estudo_fase_penalidade_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_psico_item add constraint estudo_fase_psico_item_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_recurso add constraint estudo_fase_recurso_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_regra_aprovacao add constraint estudo_fase_regra_aprovacao_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_regra_materia add constraint estudo_fase_regra_materia_materia_id_fkey FOREIGN KEY (materia_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE CASCADE;
alter table estudo_fase_regra_materia add constraint estudo_fase_regra_materia_regra_id_fkey FOREIGN KEY (regra_id) REFERENCES estudo_fase_regra_aprovacao(id) ON DELETE CASCADE;
alter table estudo_fase_simulado_pratico add constraint estudo_fase_simulado_pratico_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_taf_config add constraint estudo_fase_taf_config_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_tema add constraint estudo_fase_tema_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_tema add constraint estudo_fase_tema_item_id_fkey FOREIGN KEY (item_id) REFERENCES estudo_fase_discursiva_item(id) ON DELETE SET NULL;
alter table estudo_fase_tema_pratica add constraint estudo_fase_tema_pratica_tema_id_fkey FOREIGN KEY (tema_id) REFERENCES estudo_fase_tema(id) ON DELETE CASCADE;
alter table estudo_fase_tema_redacao_modelo add constraint estudo_fase_tema_redacao_modelo_tema_id_fkey FOREIGN KEY (tema_id) REFERENCES estudo_fase_tema(id) ON DELETE CASCADE;
alter table estudo_fase_titulo_categoria add constraint estudo_fase_titulo_categoria_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_fase_titulo_documento add constraint estudo_fase_titulo_documento_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES estudo_fase_titulo_categoria(id) ON DELETE CASCADE;
alter table estudo_fic_registro add constraint estudo_fic_registro_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_grupo add constraint estudo_grupo_criado_por_fkey FOREIGN KEY (criado_por) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_grupo_membro add constraint estudo_grupo_membro_grupo_id_fkey FOREIGN KEY (grupo_id) REFERENCES estudo_grupo(id) ON DELETE CASCADE;
alter table estudo_grupo_membro add constraint estudo_grupo_membro_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_local_prova add constraint estudo_local_prova_fase_divulgacao_id_fkey FOREIGN KEY (fase_divulgacao_id) REFERENCES estudo_fase(id) ON DELETE SET NULL;
alter table estudo_local_prova add constraint estudo_local_prova_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE CASCADE;
alter table estudo_material add constraint estudo_material_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE SET NULL;
alter table estudo_material add constraint estudo_material_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE SET NULL;
alter table estudo_material add constraint estudo_material_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_modelo_avaliacao add constraint estudo_modelo_avaliacao_concurso_origem_id_fkey FOREIGN KEY (concurso_origem_id) REFERENCES estudo_concurso(id) ON DELETE SET NULL;
alter table estudo_modelo_avaliacao add constraint estudo_modelo_avaliacao_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_plano add constraint estudo_plano_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE CASCADE;
alter table estudo_plano add constraint estudo_plano_fase_prova_id_fkey FOREIGN KEY (fase_prova_id) REFERENCES estudo_fase(id) ON DELETE SET NULL;
alter table estudo_plano_fase add constraint estudo_plano_fase_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES estudo_plano(id) ON DELETE CASCADE;
alter table estudo_plano_materia add constraint estudo_plano_materia_conteudo_id_fkey FOREIGN KEY (conteudo_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE SET NULL;
alter table estudo_plano_materia add constraint estudo_plano_materia_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES estudo_plano(id) ON DELETE CASCADE;
alter table estudo_plano_materia add constraint estudo_plano_materia_topico_atual_id_fkey FOREIGN KEY (topico_atual_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE SET NULL;
alter table estudo_pratica_correcao_ia add constraint estudo_pratica_correcao_ia_pratica_id_fkey FOREIGN KEY (pratica_id) REFERENCES estudo_fase_tema_pratica(id) ON DELETE CASCADE;
alter table estudo_pratica_correcao_mentor add constraint estudo_pratica_correcao_mentor_pratica_id_fkey FOREIGN KEY (pratica_id) REFERENCES estudo_fase_tema_pratica(id) ON DELETE CASCADE;
alter table estudo_pratica_correcao_mentor_analise_ia add constraint estudo_pratica_correcao_mentor_analise__correcao_mentor_id_fkey FOREIGN KEY (correcao_mentor_id) REFERENCES estudo_pratica_correcao_mentor(id) ON DELETE CASCADE;
alter table estudo_pratica_correcao_mentor_analise_ia add constraint estudo_pratica_correcao_mentor_analise_ia_correcao_ia_id_fkey FOREIGN KEY (correcao_ia_id) REFERENCES estudo_pratica_correcao_ia(id) ON DELETE SET NULL;
alter table estudo_questao add constraint estudo_questao_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE SET NULL;
alter table estudo_questao add constraint estudo_questao_origem_questao_id_fkey FOREIGN KEY (origem_questao_id) REFERENCES estudo_questao(id) ON DELETE SET NULL;
alter table estudo_questao_alternativa add constraint estudo_questao_alternativa_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_compartilhamento_direcionado add constraint estudo_questao_compartilhamento_direcionado_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_gabarito_historico add constraint estudo_questao_gabarito_historico_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_reporte add constraint estudo_questao_reporte_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_reporte add constraint estudo_questao_reporte_questao_origem_id_fkey FOREIGN KEY (questao_origem_id) REFERENCES estudo_questao(id) ON DELETE SET NULL;
alter table estudo_questao_resposta_real add constraint estudo_questao_resposta_real_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_topico add constraint estudo_questao_topico_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_questao_topico add constraint estudo_questao_topico_topico_id_fkey FOREIGN KEY (topico_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE CASCADE;
alter table estudo_revisao add constraint estudo_revisao_materia_id_fkey FOREIGN KEY (materia_id) REFERENCES estudo_plano_materia(id) ON DELETE CASCADE;
alter table estudo_revisao add constraint estudo_revisao_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES estudo_plano(id) ON DELETE CASCADE;
alter table estudo_revisao add constraint estudo_revisao_sessao_id_fkey FOREIGN KEY (sessao_id) REFERENCES estudo_sessao(id) ON DELETE SET NULL;
alter table estudo_revisao add constraint estudo_revisao_topico_id_fkey FOREIGN KEY (topico_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE SET NULL;
alter table estudo_sessao add constraint estudo_sessao_materia_id_fkey FOREIGN KEY (materia_id) REFERENCES estudo_plano_materia(id) ON DELETE SET NULL;
alter table estudo_sessao add constraint estudo_sessao_plano_id_fkey FOREIGN KEY (plano_id) REFERENCES estudo_plano(id) ON DELETE CASCADE;
alter table estudo_sessao add constraint estudo_sessao_topico_id_fkey FOREIGN KEY (topico_id) REFERENCES estudo_conteudo_programatico(id) ON DELETE SET NULL;
alter table estudo_tentativa add constraint estudo_tentativa_cargo_id_fkey FOREIGN KEY (cargo_id) REFERENCES estudo_cargo(id) ON DELETE SET NULL;
alter table estudo_tentativa add constraint estudo_tentativa_fase_id_fkey FOREIGN KEY (fase_id) REFERENCES estudo_fase(id) ON DELETE SET NULL;
alter table estudo_tentativa add constraint estudo_tentativa_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table estudo_tentativa_pausa add constraint estudo_tentativa_pausa_tentativa_id_fkey FOREIGN KEY (tentativa_id) REFERENCES estudo_tentativa(id) ON DELETE CASCADE;
alter table estudo_tentativa_resposta add constraint estudo_tentativa_resposta_questao_id_fkey FOREIGN KEY (questao_id) REFERENCES estudo_questao(id) ON DELETE CASCADE;
alter table estudo_tentativa_resposta add constraint estudo_tentativa_resposta_tentativa_id_fkey FOREIGN KEY (tentativa_id) REFERENCES estudo_tentativa(id) ON DELETE CASCADE;
alter table notif_preferencias add constraint notif_preferencias_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table profiles add constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table user_notifications add constraint user_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- @@SECAO sequencias_donas
alter sequence public.estudo_questao_numero_sequencial_seq owned by public.estudo_questao.numero_sequencial;

-- @@SECAO funcoes
CREATE OR REPLACE FUNCTION public.estudo_catalogo_auto_publicar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.origem_catalogo_id is null
     and exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'admin') then
    new.catalogo_publicado := true;
    new.catalogo_publicado_em := coalesce(new.catalogo_publicado_em, now());
    new.catalogo_atualizado_em := coalesce(new.catalogo_atualizado_em, now());
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_catalogo_copiar(p_chamada uuid, p_tabela text, p_filtro text, p_overrides jsonb, p_remover text[], p_ordem text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  j jsonb;
  cols text;
  n integer := 0;
begin
  for r in execute format('select to_jsonb(t) as j from public.%I t where %s %s', p_tabela, p_filtro, coalesce('order by ' || p_ordem, '')) loop
    select coalesce(jsonb_object_agg(e.key, case when m.novo is not null then to_jsonb(m.novo::text) else e.value end), '{}'::jsonb)
      into j
    from jsonb_each(r.j) e
    left join _catalogo_mapa m on m.chamada = p_chamada and jsonb_typeof(e.value) = 'string' and m.antigo::text = (e.value #>> '{}');
    j := (j - coalesce(p_remover, '{}'::text[]) - 'created_at' - 'updated_at') || coalesce(p_overrides, '{}'::jsonb);
    if p_tabela = 'estudo_questao' then j := j || jsonb_build_object('origem_questao_id', r.j ->> 'id'); end if;
    select string_agg(quote_ident(k), ',') into cols from jsonb_object_keys(j) k;
    execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', p_tabela, cols, cols, p_tabela) using j;
    n := n + 1;
  end loop;
  return n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_catalogo_importar(p_concurso uuid, p_cargos uuid[] DEFAULT NULL::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  k uuid := gen_random_uuid();
  v_conc uuid;
  v_cargos uuid[];
  v_fases uuid[];
  f_cargo text;
  f_fase text;
begin
  if v_uid is null then raise exception 'Faça login para importar.'; end if;
  if not public.user_has_estudo_module() then raise exception 'Seu acesso ao módulo Estudo não está ativo.'; end if;
  if not exists (select 1 from estudo_concurso where id = p_concurso and catalogo_publicado) then
    raise exception 'Este concurso não está no catálogo.';
  end if;

  create temp table if not exists _catalogo_mapa (chamada uuid not null, antigo uuid not null, novo uuid not null, primary key (chamada, antigo)) on commit drop;

  select coalesce(array_agg(cg.id), '{}') into v_cargos
  from estudo_cargo cg
  where cg.concurso_id = p_concurso
    and (p_cargos is null or cg.id = any(p_cargos))
    and not exists (
      select 1 from estudo_cargo meu join estudo_concurso mc on mc.id = meu.concurso_id
      where mc.user_id = v_uid and meu.origem_catalogo_cargo_id = cg.id);

  select id into v_conc from estudo_concurso where user_id = v_uid and origem_catalogo_id = p_concurso order by created_at limit 1;
  if v_conc is null then
    insert into _catalogo_mapa values (k, p_concurso, gen_random_uuid());
    perform estudo_catalogo_copiar(k, 'estudo_concurso', format('id = %L', p_concurso),
      jsonb_build_object('user_id', v_uid, 'status_interesse', 'avaliando', 'inscricao_paga', false,
                         'catalogo_publicado', false, 'catalogo_publicado_em', null, 'catalogo_atualizado_em', null,
                         'origem_catalogo_id', p_concurso, 'origem_catalogo_importado_em', now()), null);
    select novo into v_conc from _catalogo_mapa where chamada = k and antigo = p_concurso;
    insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_concurso_edital_versao where concurso_id = p_concurso;
    perform estudo_catalogo_copiar(k, 'estudo_concurso_edital_versao', format('concurso_id = %L', p_concurso), null, null);
  else
    insert into _catalogo_mapa values (k, p_concurso, v_conc);
    update estudo_concurso set origem_catalogo_importado_em = now() where id = v_conc;
  end if;

  if cardinality(v_cargos) = 0 then return v_conc; end if;
  f_cargo := format('cargo_id = any(%L::uuid[])', v_cargos);

  insert into _catalogo_mapa select k, unnest(v_cargos), gen_random_uuid();
  perform estudo_catalogo_copiar(k, 'estudo_cargo', format('id = any(%L::uuid[])', v_cargos), null, null);
  update estudo_cargo c set origem_catalogo_cargo_id = m.antigo from _catalogo_mapa m where m.chamada = k and m.novo = c.id and m.antigo = any(v_cargos);

  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_conteudo_programatico where cargo_id = any(v_cargos) and not fora_do_edital;
  perform estudo_catalogo_copiar(k, 'estudo_conteudo_programatico',
    format('cargo_id = any(%L::uuid[]) and not fora_do_edital', v_cargos),
    jsonb_build_object('owner_id', v_uid), null,
    '(with recursive arv as (select id, 0 as nivel from public.estudo_conteudo_programatico where parent_id is null and cargo_id = t.cargo_id union all select c.id, a.nivel + 1 from public.estudo_conteudo_programatico c join arv a on c.parent_id = a.id) select nivel from arv where arv.id = t.id), t.ordem');

  select coalesce(array_agg(id), '{}') into v_fases from estudo_fase where cargo_id = any(v_cargos);
  insert into _catalogo_mapa select k, unnest(v_fases), gen_random_uuid();
  perform estudo_catalogo_copiar(k, 'estudo_fase', f_cargo,
    jsonb_build_object('situacao_usuario', 'aguardando', 'resultado_status', null, 'nota', null, 'classificacao', null,
                       'tipo_prova_realizada', null, 'tipo_gabarito_realizado', null, 'meta_simulados', null), null);
  if cardinality(v_fases) = 0 then return v_conc; end if;
  f_fase := format('fase_id = any(%L::uuid[])', v_fases);

  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_anexo where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_anexo', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_checklist_item where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_checklist_item', f_fase, null,
    array['status','observacao','arquivo_url','data_validade','data_emissao','data_agendada','codigo_validacao']);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_passo where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_passo', f_fase, null, array['concluido_em']);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_penalidade where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_penalidade', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_psico_item where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_psico_item', f_fase, jsonb_build_object('realizado', false), null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_titulo_categoria where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_titulo_categoria', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_disciplina_curso where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_disciplina_curso', f_fase, null, array['frequencia','nota','status','professor']);
  perform estudo_catalogo_copiar(k, 'estudo_fase_etapa_config', f_fase, null, null);
  perform estudo_catalogo_copiar(k, 'estudo_fase_taf_config', f_fase, null, null);
  perform estudo_catalogo_copiar(k, 'estudo_fase_comunicado', f_fase, null,
    array['nota_discursiva','situacao_resultado','situacao_obs','nota_corte','local_sala','status_convocacao','parecer','parecer_obs']);
  perform estudo_catalogo_copiar(k, 'estudo_fase_cronograma_temas', f_fase, null, array['ultima_geracao_em','indicacao_manual_tema']);
  perform estudo_catalogo_copiar(k, 'estudo_fase_discursiva_config', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_discursiva_item where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_discursiva_item', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_discursiva_guia where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_discursiva_guia', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_discursiva_zerador where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_discursiva_zerador', f_fase, null, null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_criterio where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_criterio', f_fase, jsonb_build_object('dominado', false), null);
  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_fase_regra_aprovacao where fase_id = any(v_fases);
  perform estudo_catalogo_copiar(k, 'estudo_fase_regra_aprovacao', f_fase, null, null);
  perform estudo_catalogo_copiar(k, 'estudo_fase_regra_materia',
    format('regra_id in (select id from public.estudo_fase_regra_aprovacao where fase_id = any(%L::uuid[]))', v_fases), null, null);

  insert into _catalogo_mapa select k, id, gen_random_uuid() from estudo_questao where fase_id = any(v_fases) and coalesce(ativo, true);
  perform estudo_catalogo_copiar(k, 'estudo_questao', f_fase || ' and coalesce(ativo, true)',
    jsonb_build_object('owner_id', v_uid, 'compartilhada', false), array['numero_sequencial']);
  insert into _catalogo_mapa select k, a.id, gen_random_uuid() from estudo_questao_alternativa a join estudo_questao q on q.id = a.questao_id where q.fase_id = any(v_fases) and coalesce(q.ativo, true);
  perform estudo_catalogo_copiar(k, 'estudo_questao_alternativa',
    format('questao_id in (select id from public.estudo_questao where fase_id = any(%L::uuid[]) and coalesce(ativo, true))', v_fases), null, null);
  perform estudo_catalogo_copiar(k, 'estudo_questao_topico',
    format('questao_id in (select id from public.estudo_questao where fase_id = any(%L::uuid[]) and coalesce(ativo, true))', v_fases), null, null);

  return v_conc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_catalogo_listar()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(x order by x->>'data_inscricao_fim' nulls last, x->>'nome'), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'id', c.id, 'nome', c.nome, 'orgao', c.orgao, 'banca', c.banca, 'imagem_url', c.imagem_url,
      'link_oficial', c.link_oficial, 'valor_inscricao', c.valor_inscricao,
      'data_publicacao_edital', c.data_publicacao_edital, 'data_inscricao_inicio', c.data_inscricao_inicio,
      'data_inscricao_fim', c.data_inscricao_fim, 'atualizado_em', coalesce(c.catalogo_atualizado_em, c.catalogo_publicado_em),
      'meu_concurso_id', (select m.id from estudo_concurso m where m.user_id = auth.uid() and m.origem_catalogo_id = c.id order by m.created_at limit 1),
      'cargos', coalesce((select jsonb_agg(jsonb_build_object(
          'id', cg.id, 'nome_cargo', cg.nome_cargo, 'escolaridade', cg.escolaridade, 'remuneracao', cg.remuneracao,
          'vagas_gerais', cg.vagas_gerais, 'vagas_cadastro_reserva', cg.vagas_cadastro_reserva, 'imagem_url', cg.imagem_url,
          'importado', exists (select 1 from estudo_cargo meu join estudo_concurso mc on mc.id = meu.concurso_id where mc.user_id = auth.uid() and meu.origem_catalogo_cargo_id = cg.id),
          'data_prova', (select min(f.data_fase) from estudo_fase f where f.cargo_id = cg.id and f.categoria = 'prova'),
          'etapas', (select count(*) from estudo_fase f where f.cargo_id = cg.id),
          'disciplinas', (select count(*) from estudo_conteudo_programatico p where p.cargo_id = cg.id and p.parent_id is null),
          'topicos', (select count(*) from estudo_conteudo_programatico p where p.cargo_id = cg.id and p.parent_id is not null),
          'regras', (select count(*) from estudo_fase_regra_aprovacao r join estudo_fase f on f.id = r.fase_id where f.cargo_id = cg.id),
          'questoes', (select count(*) from estudo_questao q join estudo_fase f on f.id = q.fase_id where f.cargo_id = cg.id and coalesce(q.ativo, true)),
          'tem_discursiva', exists (select 1 from estudo_fase_discursiva_config d join estudo_fase f on f.id = d.fase_id where f.cargo_id = cg.id),
          'tem_taf', exists (select 1 from estudo_fase f where f.cargo_id = cg.id and f.modelo_pagina = 'taf')
        ) order by cg.nome_cargo) from estudo_cargo cg where cg.concurso_id = c.id), '[]'::jsonb)
    ) as x
    from estudo_concurso c
    where c.catalogo_publicado and public.user_has_estudo_module()
  ) s;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_catalogo_publicar(p_concurso uuid, p_publicar boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'Só o administrador publica no catálogo.'; end if;
  if not exists (select 1 from estudo_concurso where id = p_concurso and user_id = auth.uid()) then
    raise exception 'Concurso não encontrado na sua conta.';
  end if;
  if exists (select 1 from estudo_concurso where id = p_concurso and origem_catalogo_id is not null) then
    raise exception 'Este concurso é uma cópia importada do catálogo; publique o original.';
  end if;
  update estudo_concurso set
    catalogo_publicado = p_publicar,
    catalogo_publicado_em = case when p_publicar then coalesce(catalogo_publicado_em, now()) else catalogo_publicado_em end,
    catalogo_atualizado_em = case when p_publicar then now() else catalogo_atualizado_em end
  where id = p_concurso;
  if p_publicar then
    update estudo_modelo_avaliacao m set publico = true
    where m.id in (select f.modelo_avaliacao_id from estudo_fase f join estudo_cargo cg on cg.id = f.cargo_id where cg.concurso_id = p_concurso and f.modelo_avaliacao_id is not null);
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_disparar_lembretes()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  r record;
  n integer := 0;
  titulo text;
  corpo text;
  caminho text;
  email_destino text;
begin
  for r in
    select l.id, l.user_id, l.dias_antes, l.canal_app, l.canal_email,
           f.id as fase_id, f.tipo_fase, f.data_fase, f.hora_limite, f.modelo_pagina,
           cg.id as cargo_id, cg.nome_cargo, c.id as concurso_id, c.nome as concurso_nome
    from estudo_fase_lembrete l
    join estudo_fase f on f.id = l.fase_id
    join estudo_cargo cg on cg.id = f.cargo_id
    join estudo_concurso c on c.id = cg.concurso_id
    where l.ativo
      and f.data_fase is not null
      and f.data_fase - l.dias_antes = hoje
      and coalesce(f.situacao_usuario, 'aguardando') = 'aguardando'
      and (l.ultimo_envio is null or l.ultimo_envio <> hoje)
  loop
    titulo := case when r.dias_antes = 0 then 'Prazo encerra hoje: ' else 'Faltam ' || r.dias_antes || case when r.dias_antes = 1 then ' dia: ' else ' dias: ' end end
              || replace(r.tipo_fase, '_', ' ');
    corpo := r.concurso_nome || ' · ' || r.nome_cargo || ' — prazo em ' || to_char(r.data_fase, 'DD/MM/YYYY')
             || coalesce(' até ' || replace(r.hora_limite, ':', 'h'), '') || '.';
    caminho := '/estudo/' || r.concurso_id || '/cargos/' || r.cargo_id || '/fases/' || r.fase_id
               || case r.modelo_pagina when 'prazo_administrativo' then '/prazo' when 'convocacao_resultado' then '/convocacao' else '' end;

    if r.canal_app then
      insert into user_notifications (id, user_id, type, title, body, link, read)
      values (gen_random_uuid(), r.user_id, 'estudo_prazo', titulo, corpo, caminho, false);
    end if;

    if r.canal_email then
      select email into email_destino from auth.users where id = r.user_id;
      if email_destino is not null then
        insert into notification_queue (type, recipient_email, payload)
        values ('estudo_lembrete', email_destino, jsonb_build_object('titulo', titulo, 'mensagem', corpo, 'link', caminho));
      end if;
    end if;

    update estudo_fase_lembrete set ultimo_envio = hoje where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_questoes_resolvidas(p_desde timestamp with time zone, p_ate timestamp with time zone)
 RETURNS TABLE(topico_id uuid, dia date, total integer, acertos integer, ultima timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select qt.topico_id,
         (r.respondida_em at time zone 'America/Sao_Paulo')::date as dia,
         count(*)::int as total,
         count(*) filter (where r.correta)::int as acertos,
         max(r.respondida_em) as ultima
  from public.estudo_tentativa_resposta r
  join public.estudo_tentativa t on t.id = r.tentativa_id
  join public.estudo_questao_topico qt on qt.questao_id = r.questao_id
  where t.user_id = auth.uid()
    and r.respondida_em >= p_desde and r.respondida_em < p_ate
  group by 1, 2
$function$
;

CREATE OR REPLACE FUNCTION public.estudo_ranking_grupo(check_grupo_id uuid)
 RETURNS TABLE(membro_user_id uuid, display_name text, avatar_url text, corretas bigint, avaliaveis bigint, tempo_medio_segundos numeric, dias_distintos integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (
    select 1 from public.estudo_grupo_membro gm
    where gm.grupo_id = check_grupo_id and gm.user_id = auth.uid() and gm.status = 'aceito'
  ) then
    raise exception 'Você não é membro desse grupo.';
  end if;

  return query
    select
      gm.user_id,
      p.display_name,
      p.avatar_url,
      coalesce(sum(case when r.correta = true then 1 else 0 end), 0)::bigint as corretas,
      coalesce(sum(case when r.correta is not null then 1 else 0 end), 0)::bigint as avaliaveis,
      coalesce(avg(r.tempo_gasto_segundos), 0) as tempo_medio_segundos,
      coalesce(count(distinct date(t.iniciado_em)), 0)::integer as dias_distintos
    from public.estudo_grupo_membro gm
    join public.profiles p on p.id = gm.user_id
    left join public.estudo_tentativa t on t.user_id = gm.user_id
    left join public.estudo_tentativa_resposta r on r.tentativa_id = t.id
    where gm.grupo_id = check_grupo_id and gm.status = 'aceito'
    group by gm.user_id, p.display_name, p.avatar_url;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_cargo(check_cargo_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_cargo cg
    join public.estudo_concurso c on c.id = cg.concurso_id
    where cg.id = check_cargo_id
      and (c.user_id = auth.uid() or public.user_tem_acesso_duelo_ao_cargo(cg.id))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_concurso(check_concurso_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return exists (
    select 1 from public.estudo_concurso c
    where c.id = check_concurso_id and c.user_id = auth.uid()
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_fase(check_fase_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_fase f
    where f.id = check_fase_id and public.user_can_view_cargo(f.cargo_id)
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_grupo(check_grupo_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_grupo g
    where g.id = check_grupo_id
      and (
        g.criado_por = auth.uid()
        or exists (
          select 1 from public.estudo_grupo_membro gm
          where gm.grupo_id = g.id and gm.user_id = auth.uid() and gm.status = 'aceito'
        )
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_questao(check_questao_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_questao q
    where q.id = check_questao_id
      and (
        q.owner_id = auth.uid()
        or q.compartilhada = true
        or exists (
          select 1 from public.estudo_questao_compartilhamento_direcionado c
          where c.questao_id = q.id and c.destinatario_id = auth.uid()
        )
        or (q.fase_id is not null and public.user_can_view_fase(q.fase_id))
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_can_view_tentativa(check_tentativa_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_tentativa t
    where t.id = check_tentativa_id and t.user_id = auth.uid()
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_has_estudo_module()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    public.is_admin()
    or exists (
      select 1 from public.account_modules
      where user_id = auth.uid() and module_key = 'estudo' and status = 'active'
    );
$function$
;

CREATE OR REPLACE FUNCTION public.user_tem_acesso_duelo_ao_cargo(check_cargo_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_duelo d
    where d.cargo_id = check_cargo_id
      and d.status in ('pendente', 'aceito', 'concluido')
      and (d.desafiante_id = auth.uid() or d.desafiado_id = auth.uid())
  );
$function$
;

CREATE OR REPLACE FUNCTION public.user_tem_compartilhamento_conteudo(check_cargo_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.estudo_conteudo_compartilhamento cc
    where cc.cargo_id = check_cargo_id and cc.compartilhado_com = auth.uid()
  );
$function$
;


-- @@SECAO indices
CREATE INDEX IF NOT EXISTS idx_caderno_caligrafia_grupo ON public.estudo_caderno_caligrafia USING btree (grupo_id);
CREATE INDEX IF NOT EXISTS estudo_concurso_catalogo_idx ON public.estudo_concurso USING btree (catalogo_publicado) WHERE catalogo_publicado;
CREATE INDEX IF NOT EXISTS estudo_concurso_origem_idx ON public.estudo_concurso USING btree (user_id, origem_catalogo_id);
CREATE INDEX IF NOT EXISTS idx_concurso_alerta_concurso ON public.estudo_concurso_alerta USING btree (concurso_id);
CREATE INDEX IF NOT EXISTS estudo_conteudo_compartilhamento_com_idx ON public.estudo_conteudo_compartilhamento USING btree (compartilhado_com);
CREATE INDEX IF NOT EXISTS estudo_conteudo_compartilhamento_por_idx ON public.estudo_conteudo_compartilhamento USING btree (compartilhado_por);
CREATE INDEX IF NOT EXISTS estudo_conteudo_programatico_cargo_idx ON public.estudo_conteudo_programatico USING btree (cargo_id);
CREATE INDEX IF NOT EXISTS estudo_conteudo_programatico_parent_idx ON public.estudo_conteudo_programatico USING btree (parent_id);
CREATE INDEX IF NOT EXISTS estudo_duelo_desafiado_idx ON public.estudo_duelo USING btree (desafiado_id);
CREATE INDEX IF NOT EXISTS estudo_duelo_desafiante_idx ON public.estudo_duelo USING btree (desafiante_id);
CREATE INDEX IF NOT EXISTS estudo_duelo_grupo_idx ON public.estudo_duelo USING btree (grupo_id);
CREATE INDEX IF NOT EXISTS estudo_fase_comprovante_fase_idx ON public.estudo_fase_comprovante USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_disciplina_curso_fase_idx ON public.estudo_fase_disciplina_curso USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_disciplina_resultado_fase_idx ON public.estudo_fase_disciplina_resultado USING btree (fase_id);
CREATE INDEX IF NOT EXISTS idx_discursiva_guia_fase ON public.estudo_fase_discursiva_guia USING btree (fase_id);
CREATE INDEX IF NOT EXISTS idx_discursiva_item_fase ON public.estudo_fase_discursiva_item USING btree (fase_id);
CREATE INDEX IF NOT EXISTS idx_discursiva_zerador_fase ON public.estudo_fase_discursiva_zerador USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_lembrete_fase_idx ON public.estudo_fase_lembrete USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_passo_fase_idx ON public.estudo_fase_passo USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_penalidade_fase_idx ON public.estudo_fase_penalidade USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_psico_item_fase_idx ON public.estudo_fase_psico_item USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_recurso_fase_idx ON public.estudo_fase_recurso USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fase_simulado_pratico_fase_idx ON public.estudo_fase_simulado_pratico USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_fic_registro_owner_idx ON public.estudo_fic_registro USING btree (owner_id);
CREATE INDEX IF NOT EXISTS estudo_grupo_membro_grupo_idx ON public.estudo_grupo_membro USING btree (grupo_id);
CREATE INDEX IF NOT EXISTS estudo_grupo_membro_user_idx ON public.estudo_grupo_membro USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_ia_chamada_log_created ON public.estudo_ia_chamada_log USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_estudo_material_conteudo ON public.estudo_material USING btree (conteudo_id);
CREATE INDEX IF NOT EXISTS idx_estudo_material_owner ON public.estudo_material USING btree (owner_id);
CREATE INDEX IF NOT EXISTS estudo_modelo_avaliacao_banca_idx ON public.estudo_modelo_avaliacao USING btree (owner_id, lower(banca), ano DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_estudo_plano_cargo_ativo ON public.estudo_plano USING btree (cargo_id) WHERE ativo;
CREATE INDEX IF NOT EXISTS idx_plano_fase_plano ON public.estudo_plano_fase USING btree (plano_id);
CREATE INDEX IF NOT EXISTS idx_plano_materia_plano ON public.estudo_plano_materia USING btree (plano_id);
CREATE INDEX IF NOT EXISTS estudo_questao_fase_idx ON public.estudo_questao USING btree (fase_id);
CREATE INDEX IF NOT EXISTS estudo_questao_alternativa_questao_idx ON public.estudo_questao_alternativa USING btree (questao_id);
CREATE INDEX IF NOT EXISTS estudo_questao_gabarito_historico_questao_idx ON public.estudo_questao_gabarito_historico USING btree (questao_id);
CREATE INDEX IF NOT EXISTS estudo_questao_topico_topico_idx ON public.estudo_questao_topico USING btree (topico_id);
CREATE INDEX IF NOT EXISTS idx_estudo_revisao_plano_data ON public.estudo_revisao USING btree (plano_id, data_prevista) WHERE (NOT feita);
CREATE INDEX IF NOT EXISTS idx_estudo_sessao_plano ON public.estudo_sessao USING btree (plano_id, inicio DESC);
CREATE INDEX IF NOT EXISTS estudo_tentativa_cargo_idx ON public.estudo_tentativa USING btree (cargo_id);
CREATE INDEX IF NOT EXISTS estudo_tentativa_user_idx ON public.estudo_tentativa USING btree (user_id);
CREATE INDEX IF NOT EXISTS estudo_tentativa_pausa_tentativa_idx ON public.estudo_tentativa_pausa USING btree (tentativa_id);
CREATE INDEX IF NOT EXISTS estudo_tentativa_resposta_questao_idx ON public.estudo_tentativa_resposta USING btree (questao_id);
CREATE INDEX IF NOT EXISTS estudo_tentativa_resposta_tentativa_idx ON public.estudo_tentativa_resposta USING btree (tentativa_id);
CREATE INDEX IF NOT EXISTS notification_queue_resumo ON public.notification_queue USING btree (user_id) WHERE (status = 'aguardando_resumo'::text);

-- @@SECAO gatilhos
CREATE TRIGGER estudo_concurso_auto_publicar BEFORE INSERT ON public.estudo_concurso FOR EACH ROW EXECUTE FUNCTION estudo_catalogo_auto_publicar();

-- @@SECAO rls
alter table public.app_config enable row level security;
alter table public.estudo_banco_textos_caligrafia enable row level security;
alter table public.estudo_caderno_caligrafia enable row level security;
alter table public.estudo_caderno_caligrafia_pratica enable row level security;
alter table public.estudo_cargo enable row level security;
alter table public.estudo_concurso enable row level security;
alter table public.estudo_concurso_alerta enable row level security;
alter table public.estudo_concurso_edital_versao enable row level security;
alter table public.estudo_conteudo_compartilhamento enable row level security;
alter table public.estudo_conteudo_programatico enable row level security;
alter table public.estudo_duelo enable row level security;
alter table public.estudo_fase enable row level security;
alter table public.estudo_fase_anexo enable row level security;
alter table public.estudo_fase_checklist_item enable row level security;
alter table public.estudo_fase_comprovante enable row level security;
alter table public.estudo_fase_comunicado enable row level security;
alter table public.estudo_fase_criterio enable row level security;
alter table public.estudo_fase_criterio_registro enable row level security;
alter table public.estudo_fase_cronograma_temas enable row level security;
alter table public.estudo_fase_disciplina_curso enable row level security;
alter table public.estudo_fase_disciplina_resultado enable row level security;
alter table public.estudo_fase_discursiva_config enable row level security;
alter table public.estudo_fase_discursiva_guia enable row level security;
alter table public.estudo_fase_discursiva_item enable row level security;
alter table public.estudo_fase_discursiva_zerador enable row level security;
alter table public.estudo_fase_etapa_config enable row level security;
alter table public.estudo_fase_lembrete enable row level security;
alter table public.estudo_fase_passo enable row level security;
alter table public.estudo_fase_penalidade enable row level security;
alter table public.estudo_fase_psico_item enable row level security;
alter table public.estudo_fase_recurso enable row level security;
alter table public.estudo_fase_regra_aprovacao enable row level security;
alter table public.estudo_fase_regra_materia enable row level security;
alter table public.estudo_fase_simulado_pratico enable row level security;
alter table public.estudo_fase_taf_config enable row level security;
alter table public.estudo_fase_tema enable row level security;
alter table public.estudo_fase_tema_pratica enable row level security;
alter table public.estudo_fase_tema_redacao_modelo enable row level security;
alter table public.estudo_fase_titulo_categoria enable row level security;
alter table public.estudo_fase_titulo_documento enable row level security;
alter table public.estudo_fic_registro enable row level security;
alter table public.estudo_grupo enable row level security;
alter table public.estudo_grupo_membro enable row level security;
alter table public.estudo_ia_chamada_log enable row level security;
alter table public.estudo_local_prova enable row level security;
alter table public.estudo_material enable row level security;
alter table public.estudo_modelo_avaliacao enable row level security;
alter table public.estudo_plano enable row level security;
alter table public.estudo_plano_fase enable row level security;
alter table public.estudo_plano_materia enable row level security;
alter table public.estudo_pratica_correcao_ia enable row level security;
alter table public.estudo_pratica_correcao_mentor enable row level security;
alter table public.estudo_pratica_correcao_mentor_analise_ia enable row level security;
alter table public.estudo_questao enable row level security;
alter table public.estudo_questao_alternativa enable row level security;
alter table public.estudo_questao_compartilhamento_direcionado enable row level security;
alter table public.estudo_questao_gabarito_historico enable row level security;
alter table public.estudo_questao_reporte enable row level security;
alter table public.estudo_questao_resposta_real enable row level security;
alter table public.estudo_questao_topico enable row level security;
alter table public.estudo_revisao enable row level security;
alter table public.estudo_sessao enable row level security;
alter table public.estudo_tentativa enable row level security;
alter table public.estudo_tentativa_pausa enable row level security;
alter table public.estudo_tentativa_resposta enable row level security;
alter table public.notif_preferencias enable row level security;
alter table public.notification_queue enable row level security;
alter table public.profiles enable row level security;
alter table public.user_notifications enable row level security;
create policy "Qualquer usuário autenticado vê o banco de textos" on estudo_banco_textos_caligrafia as permissive for select to public using ((auth.uid() IS NOT NULL));
create policy "Gerencio cadernos das minhas fases" on estudo_caderno_caligrafia as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo cadernos de fases que posso ver" on estudo_caderno_caligrafia as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio práticas de caligrafia das minhas fases" on estudo_caderno_caligrafia_pratica as permissive for all to public using ((caderno_id IN ( SELECT estudo_caderno_caligrafia.id
   FROM estudo_caderno_caligrafia
  WHERE user_can_view_fase(estudo_caderno_caligrafia.fase_id))));
create policy "Vejo práticas de caligrafia que posso ver" on estudo_caderno_caligrafia_pratica as permissive for select to public using ((caderno_id IN ( SELECT estudo_caderno_caligrafia.id
   FROM estudo_caderno_caligrafia
  WHERE user_can_view_fase(estudo_caderno_caligrafia.fase_id))));
create policy "Gerencio cargos dos meus concursos" on estudo_cargo as permissive for all to public using (user_can_view_concurso(concurso_id)) with check ((user_can_view_concurso(concurso_id) AND user_has_estudo_module()));
create policy "Vejo cargos de concursos que posso ver" on estudo_cargo as permissive for select to public using (user_can_view_concurso(concurso_id));
create policy "Crio concurso com módulo liberado" on estudo_concurso as permissive for insert to public with check (((user_id = auth.uid()) AND user_has_estudo_module()));
create policy "Edito meus próprios concursos" on estudo_concurso as permissive for update to public using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Excluo meus próprios concursos" on estudo_concurso as permissive for delete to public using ((user_id = auth.uid()));
create policy "Vejo meus próprios concursos" on estudo_concurso as permissive for select to public using (user_can_view_concurso(id));
create policy "Gerencio alertas dos meus concursos" on estudo_concurso_alerta as permissive for all to public using (user_can_view_concurso(concurso_id)) with check (user_can_view_concurso(concurso_id));
create policy "Vejo alertas de concursos que posso ver" on estudo_concurso_alerta as permissive for select to public using (user_can_view_concurso(concurso_id));
create policy "Gerencio versões de edital dos meus concursos" on estudo_concurso_edital_versao as permissive for all to public using (user_can_view_concurso(concurso_id)) with check ((user_can_view_concurso(concurso_id) AND user_has_estudo_module()));
create policy "Vejo versões de edital de concursos que posso ver" on estudo_concurso_edital_versao as permissive for select to public using (user_can_view_concurso(concurso_id));
create policy "Revogo ou removo um compartilhamento" on estudo_conteudo_compartilhamento as permissive for delete to public using (((compartilhado_por = auth.uid()) OR (compartilhado_com = auth.uid())));
create policy "Só o dono do cargo compartilha" on estudo_conteudo_compartilhamento as permissive for insert to public with check (((compartilhado_por = auth.uid()) AND (EXISTS ( SELECT 1
   FROM (estudo_cargo cg
     JOIN estudo_concurso c ON ((c.id = cg.concurso_id)))
  WHERE ((cg.id = estudo_conteudo_compartilhamento.cargo_id) AND (c.user_id = auth.uid())))) AND user_has_estudo_module()));
create policy "Vejo compartilhamentos que fiz ou recebi" on estudo_conteudo_compartilhamento as permissive for select to public using (((compartilhado_por = auth.uid()) OR (compartilhado_com = auth.uid())));
create policy "Gerencio meu conteúdo avulso ou de cargos" on estudo_conteudo_programatico as permissive for all to public using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Vejo meu conteúdo avulso ou de cargos que posso ver/compart" on estudo_conteudo_programatico as permissive for select to public using ((((cargo_id IS NOT NULL) AND (user_can_view_cargo(cargo_id) OR user_tem_compartilhamento_conteudo(cargo_id))) OR (owner_id = auth.uid())));
create policy "Crio duelo como desafiante, sendo membro do grupo" on estudo_duelo as permissive for insert to public with check (((desafiante_id = auth.uid()) AND user_has_estudo_module() AND (EXISTS ( SELECT 1
   FROM estudo_grupo_membro gm
  WHERE ((gm.grupo_id = estudo_duelo.grupo_id) AND (gm.user_id = auth.uid()) AND (gm.status = 'aceito'::text))))));
create policy "Os dois envolvidos podem atualizar o duelo" on estudo_duelo as permissive for update to public using (((desafiante_id = auth.uid()) OR (desafiado_id = auth.uid()))) with check (((desafiante_id = auth.uid()) OR (desafiado_id = auth.uid())));
create policy "Vejo duelos em que sou desafiante ou desafiado" on estudo_duelo as permissive for select to public using (((desafiante_id = auth.uid()) OR (desafiado_id = auth.uid())));
create policy "Gerencio fases dos meus cargos" on estudo_fase as permissive for all to public using (user_can_view_cargo(cargo_id)) with check ((user_can_view_cargo(cargo_id) AND user_has_estudo_module()));
create policy "Vejo fases de cargos que posso ver" on estudo_fase as permissive for select to public using (user_can_view_cargo(cargo_id));
create policy "Gerencio anexos das minhas fases" on estudo_fase_anexo as permissive for all to public using (user_can_view_fase(fase_id)) with check ((user_can_view_fase(fase_id) AND user_has_estudo_module()));
create policy "Vejo anexos de fases que posso ver" on estudo_fase_anexo as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio itens de checklist das minhas fases" on estudo_fase_checklist_item as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo itens de checklist de fases que posso ver" on estudo_fase_checklist_item as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio comprovantes das minhas fases" on estudo_fase_comprovante as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo comprovantes de fases que posso ver" on estudo_fase_comprovante as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio comunicado das minhas fases" on estudo_fase_comunicado as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo comunicado de fases que posso ver" on estudo_fase_comunicado as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio critérios das minhas fases" on estudo_fase_criterio as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo critérios de fases que posso ver" on estudo_fase_criterio as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio registros das minhas fases" on estudo_fase_criterio_registro as permissive for all to public using ((criterio_id IN ( SELECT estudo_fase_criterio.id
   FROM estudo_fase_criterio
  WHERE user_can_view_fase(estudo_fase_criterio.fase_id))));
create policy "Vejo registros de critérios que posso ver" on estudo_fase_criterio_registro as permissive for select to public using ((criterio_id IN ( SELECT estudo_fase_criterio.id
   FROM estudo_fase_criterio
  WHERE user_can_view_fase(estudo_fase_criterio.fase_id))));
create policy "Gerencio cronograma das minhas fases" on estudo_fase_cronograma_temas as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo cronograma de fases que posso ver" on estudo_fase_cronograma_temas as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio disciplinas do curso das minhas fases" on estudo_fase_disciplina_curso as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo disciplinas do curso de fases que posso ver" on estudo_fase_disciplina_curso as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio desempenho por disciplina das minhas fases" on estudo_fase_disciplina_resultado as permissive for all to public using (user_can_view_fase(fase_id)) with check ((user_can_view_fase(fase_id) AND user_has_estudo_module()));
create policy "Vejo desempenho por disciplina de fases que posso ver" on estudo_fase_disciplina_resultado as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio config discursiva das minhas fases" on estudo_fase_discursiva_config as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo config discursiva de fases que posso ver" on estudo_fase_discursiva_config as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio guia discursiva das minhas fases" on estudo_fase_discursiva_guia as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo guia discursiva de fases que posso ver" on estudo_fase_discursiva_guia as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio itens discursiva das minhas fases" on estudo_fase_discursiva_item as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo itens discursiva de fases que posso ver" on estudo_fase_discursiva_item as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio zeradores das minhas fases" on estudo_fase_discursiva_zerador as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo zeradores de fases que posso ver" on estudo_fase_discursiva_zerador as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio config da etapa das minhas fases" on estudo_fase_etapa_config as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo config da etapa de fases que posso ver" on estudo_fase_etapa_config as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Meus lembretes de fase" on estudo_fase_lembrete as permissive for all to public using (((user_id = auth.uid()) AND user_can_view_fase(fase_id))) with check (((user_id = auth.uid()) AND user_can_view_fase(fase_id)));
create policy "Gerencio passos das minhas fases" on estudo_fase_passo as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo passos de fases que posso ver" on estudo_fase_passo as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio penalidades das minhas fases" on estudo_fase_penalidade as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo penalidades de fases que posso ver" on estudo_fase_penalidade as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio itens psico das minhas fases" on estudo_fase_psico_item as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo itens psico de fases que posso ver" on estudo_fase_psico_item as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio recursos das minhas fases" on estudo_fase_recurso as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo recursos de fases que posso ver" on estudo_fase_recurso as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio regras das minhas fases" on estudo_fase_regra_aprovacao as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo regras de fases que posso ver" on estudo_fase_regra_aprovacao as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio vínculos das minhas regras" on estudo_fase_regra_materia as permissive for all to public using ((regra_id IN ( SELECT estudo_fase_regra_aprovacao.id
   FROM estudo_fase_regra_aprovacao
  WHERE user_can_view_fase(estudo_fase_regra_aprovacao.fase_id))));
create policy "Vejo vínculos de regras que posso ver" on estudo_fase_regra_materia as permissive for select to public using ((regra_id IN ( SELECT estudo_fase_regra_aprovacao.id
   FROM estudo_fase_regra_aprovacao
  WHERE user_can_view_fase(estudo_fase_regra_aprovacao.fase_id))));
create policy "Gerencio simulados praticos das minhas fases" on estudo_fase_simulado_pratico as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo simulados praticos de fases que posso ver" on estudo_fase_simulado_pratico as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio config TAF das minhas fases" on estudo_fase_taf_config as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo config TAF de fases que posso ver" on estudo_fase_taf_config as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio temas das minhas fases" on estudo_fase_tema as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo temas de fases que posso ver" on estudo_fase_tema as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio práticas das minhas fases" on estudo_fase_tema_pratica as permissive for all to public using ((tema_id IN ( SELECT estudo_fase_tema.id
   FROM estudo_fase_tema
  WHERE user_can_view_fase(estudo_fase_tema.fase_id))));
create policy "Vejo práticas de temas que posso ver" on estudo_fase_tema_pratica as permissive for select to public using ((tema_id IN ( SELECT estudo_fase_tema.id
   FROM estudo_fase_tema
  WHERE user_can_view_fase(estudo_fase_tema.fase_id))));
create policy "Gerencio redações modelo dos meus temas" on estudo_fase_tema_redacao_modelo as permissive for all to public using ((tema_id IN ( SELECT estudo_fase_tema.id
   FROM estudo_fase_tema
  WHERE user_can_view_fase(estudo_fase_tema.fase_id))));
create policy "Vejo redações modelo de temas que posso ver" on estudo_fase_tema_redacao_modelo as permissive for select to public using ((tema_id IN ( SELECT estudo_fase_tema.id
   FROM estudo_fase_tema
  WHERE user_can_view_fase(estudo_fase_tema.fase_id))));
create policy "Gerencio categorias de títulos das minhas fases" on estudo_fase_titulo_categoria as permissive for all to public using (user_can_view_fase(fase_id));
create policy "Vejo categorias de títulos de fases que posso ver" on estudo_fase_titulo_categoria as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Gerencio documentos de títulos das minhas fases" on estudo_fase_titulo_documento as permissive for all to public using ((categoria_id IN ( SELECT estudo_fase_titulo_categoria.id
   FROM estudo_fase_titulo_categoria
  WHERE user_can_view_fase(estudo_fase_titulo_categoria.fase_id))));
create policy "Vejo documentos de títulos que posso ver" on estudo_fase_titulo_documento as permissive for select to public using ((categoria_id IN ( SELECT estudo_fase_titulo_categoria.id
   FROM estudo_fase_titulo_categoria
  WHERE user_can_view_fase(estudo_fase_titulo_categoria.fase_id))));
create policy "Minha FIC" on estudo_fic_registro as permissive for all to public using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Crio grupo com módulo liberado" on estudo_grupo as permissive for insert to public with check (((criado_por = auth.uid()) AND user_has_estudo_module()));
create policy "Só quem criou edita o grupo" on estudo_grupo as permissive for update to public using ((criado_por = auth.uid())) with check ((criado_por = auth.uid()));
create policy "Só quem criou exclui o grupo" on estudo_grupo as permissive for delete to public using ((criado_por = auth.uid()));
create policy "Vejo grupos que sou membro ou criei" on estudo_grupo as permissive for select to public using (user_can_view_grupo(id));
create policy "Aceito meu convite ou o criador gerencia membros" on estudo_grupo_membro as permissive for update to public using (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM estudo_grupo g
  WHERE ((g.id = estudo_grupo_membro.grupo_id) AND (g.criado_por = auth.uid())))))) with check (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM estudo_grupo g
  WHERE ((g.id = estudo_grupo_membro.grupo_id) AND (g.criado_por = auth.uid()))))));
create policy "Saio do grupo ou o criador remove membros" on estudo_grupo_membro as permissive for delete to public using (((user_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM estudo_grupo g
  WHERE ((g.id = estudo_grupo_membro.grupo_id) AND (g.criado_por = auth.uid()))))));
create policy "Só quem criou o grupo convida" on estudo_grupo_membro as permissive for insert to public with check (((EXISTS ( SELECT 1
   FROM estudo_grupo g
  WHERE ((g.id = estudo_grupo_membro.grupo_id) AND (g.criado_por = auth.uid())))) AND user_has_estudo_module()));
create policy "Vejo minha própria participação ou membros de grupos que vej" on estudo_grupo_membro as permissive for select to public using (((user_id = auth.uid()) OR user_can_view_grupo(grupo_id)));
create policy "Admin vê log de chamadas de IA" on estudo_ia_chamada_log as permissive for select to public using (is_admin());
create policy "Gerencio local de prova das minhas fases" on estudo_local_prova as permissive for all to public using (user_can_view_fase(fase_id)) with check (user_can_view_fase(fase_id));
create policy "Vejo local de prova de fases que posso ver" on estudo_local_prova as permissive for select to public using (user_can_view_fase(fase_id));
create policy "Meu acervo" on estudo_material as permissive for all to public using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy estudo_modelo_avaliacao_dono on estudo_modelo_avaliacao as permissive for all to public using ((owner_id = auth.uid())) with check (((owner_id = auth.uid()) AND user_has_estudo_module()));
create policy estudo_modelo_avaliacao_publico_ler on estudo_modelo_avaliacao as permissive for select to public using ((publico AND user_has_estudo_module()));
create policy "Plano dos meus cargos" on estudo_plano as permissive for all to public using (user_can_view_cargo(cargo_id)) with check (user_can_view_cargo(cargo_id));
create policy "Fases dos meus planos" on estudo_plano_fase as permissive for all to public using ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_plano_fase.plano_id) AND user_can_view_cargo(p.cargo_id))))) with check ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_plano_fase.plano_id) AND user_can_view_cargo(p.cargo_id)))));
create policy "Matérias dos meus planos" on estudo_plano_materia as permissive for all to public using ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_plano_materia.plano_id) AND user_can_view_cargo(p.cargo_id))))) with check ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_plano_materia.plano_id) AND user_can_view_cargo(p.cargo_id)))));
create policy "Gerencio correções IA das minhas práticas" on estudo_pratica_correcao_ia as permissive for all to public using ((pratica_id IN ( SELECT p.id
   FROM (estudo_fase_tema_pratica p
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Vejo correções IA de práticas que posso ver" on estudo_pratica_correcao_ia as permissive for select to public using ((pratica_id IN ( SELECT p.id
   FROM (estudo_fase_tema_pratica p
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Gerencio correções de mentor das minhas práticas" on estudo_pratica_correcao_mentor as permissive for all to public using ((pratica_id IN ( SELECT p.id
   FROM (estudo_fase_tema_pratica p
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Vejo correções de mentor que posso ver" on estudo_pratica_correcao_mentor as permissive for select to public using ((pratica_id IN ( SELECT p.id
   FROM (estudo_fase_tema_pratica p
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Gerencio análises da IA sobre mentor das minhas práticas" on estudo_pratica_correcao_mentor_analise_ia as permissive for all to public using ((correcao_mentor_id IN ( SELECT cm.id
   FROM ((estudo_pratica_correcao_mentor cm
     JOIN estudo_fase_tema_pratica p ON ((p.id = cm.pratica_id)))
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Vejo análises da IA sobre mentor que posso ver" on estudo_pratica_correcao_mentor_analise_ia as permissive for select to public using ((correcao_mentor_id IN ( SELECT cm.id
   FROM ((estudo_pratica_correcao_mentor cm
     JOIN estudo_fase_tema_pratica p ON ((p.id = cm.pratica_id)))
     JOIN estudo_fase_tema t ON ((t.id = p.tema_id)))
  WHERE user_can_view_fase(t.fase_id))));
create policy "Gerencio minhas questões avulsas ou de fases" on estudo_questao as permissive for all to public using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Qualquer usuário autenticado pode ver questões compartilhadas" on estudo_questao as permissive for select to public using ((compartilhada = true));
create policy "Vejo minhas questões avulsas ou de fases que posso ver" on estudo_questao as permissive for select to public using ((((fase_id IS NOT NULL) AND user_can_view_fase(fase_id)) OR (owner_id = auth.uid())));
create policy "Vejo questões compartilhadas diretamente comigo" on estudo_questao as permissive for select to public using ((EXISTS ( SELECT 1
   FROM estudo_questao_compartilhamento_direcionado c
  WHERE ((c.questao_id = estudo_questao.id) AND (c.destinatario_id = auth.uid())))));
create policy "Gerencio alternativas das minhas questões" on estudo_questao_alternativa as permissive for all to public using (user_can_view_questao(questao_id)) with check ((user_can_view_questao(questao_id) AND user_has_estudo_module()));
create policy "Vejo alternativas de questões que posso ver" on estudo_questao_alternativa as permissive for select to public using (user_can_view_questao(questao_id));
create policy "Destinatario ve o que foi compartilhado com ele" on estudo_questao_compartilhamento_direcionado as permissive for select to public using ((destinatario_id = auth.uid()));
create policy "Remetente gerencia seus compartilhamentos direcionados" on estudo_questao_compartilhamento_direcionado as permissive for all to public using ((remetente_id = auth.uid())) with check ((remetente_id = auth.uid()));
create policy "Gerencio histórico de gabarito das minhas questões" on estudo_questao_gabarito_historico as permissive for all to public using (user_can_view_questao(questao_id)) with check ((user_can_view_questao(questao_id) AND user_has_estudo_module()));
create policy "Vejo histórico de gabarito de questões que posso ver" on estudo_questao_gabarito_historico as permissive for select to public using (user_can_view_questao(questao_id));
create policy "Dono original ve reportes de questoes emprestadas" on estudo_questao_reporte as permissive for select to public using (((questao_origem_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM estudo_questao q
  WHERE ((q.id = estudo_questao_reporte.questao_origem_id) AND (q.owner_id = auth.uid()))))));
create policy "Usuários veem e criam seus próprios reportes" on estudo_questao_reporte as permissive for all to public using ((owner_id = auth.uid())) with check ((owner_id = auth.uid()));
create policy "Gerencio respostas reais das minhas questões" on estudo_questao_resposta_real as permissive for all to public using (user_can_view_questao(questao_id)) with check ((user_can_view_questao(questao_id) AND user_has_estudo_module()));
create policy "Vejo respostas reais de questões que posso ver" on estudo_questao_resposta_real as permissive for select to public using (user_can_view_questao(questao_id));
create policy "Gerencio vínculos de tópico das minhas questões" on estudo_questao_topico as permissive for all to public using (user_can_view_questao(questao_id)) with check ((user_can_view_questao(questao_id) AND user_has_estudo_module()));
create policy "Vejo vínculos de tópico de questões que posso ver" on estudo_questao_topico as permissive for select to public using (user_can_view_questao(questao_id));
create policy "Revisões dos meus planos" on estudo_revisao as permissive for all to public using ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_revisao.plano_id) AND user_can_view_cargo(p.cargo_id))))) with check ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_revisao.plano_id) AND user_can_view_cargo(p.cargo_id)))));
create policy "Sessões dos meus planos" on estudo_sessao as permissive for all to public using ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_sessao.plano_id) AND user_can_view_cargo(p.cargo_id))))) with check ((EXISTS ( SELECT 1
   FROM estudo_plano p
  WHERE ((p.id = estudo_sessao.plano_id) AND user_can_view_cargo(p.cargo_id)))));
create policy "Crio tentativa própria com módulo liberado" on estudo_tentativa as permissive for insert to public with check (((user_id = auth.uid()) AND user_has_estudo_module()));
create policy "Edito minhas próprias tentativas" on estudo_tentativa as permissive for update to public using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Excluo minhas próprias tentativas" on estudo_tentativa as permissive for delete to public using ((user_id = auth.uid()));
create policy "Vejo minhas próprias tentativas" on estudo_tentativa as permissive for select to public using ((user_id = auth.uid()));
create policy "Gerencio pausas das minhas tentativas" on estudo_tentativa_pausa as permissive for all to public using (user_can_view_tentativa(tentativa_id)) with check (user_can_view_tentativa(tentativa_id));
create policy "Vejo pausas de tentativas que posso ver" on estudo_tentativa_pausa as permissive for select to public using (user_can_view_tentativa(tentativa_id));
create policy "Gerencio respostas das minhas tentativas" on estudo_tentativa_resposta as permissive for all to public using (user_can_view_tentativa(tentativa_id)) with check (user_can_view_tentativa(tentativa_id));
create policy "Vejo respostas de tentativas que posso ver" on estudo_tentativa_resposta as permissive for select to public using (user_can_view_tentativa(tentativa_id));
create policy notif_pref_alterar on notif_preferencias as permissive for update to authenticated using ((user_id = auth.uid()));
create policy notif_pref_inserir on notif_preferencias as permissive for insert to authenticated with check ((user_id = auth.uid()));
create policy notif_pref_ver on notif_preferencias as permissive for select to authenticated using ((user_id = auth.uid()));
create policy notification_queue_inserir on notification_queue as permissive for insert to authenticated with check (true);
create policy "Admins atualizam qualquer perfil" on profiles as permissive for update to public using (is_admin());
create policy "Admins veem todos os perfis" on profiles as permissive for select to public using (is_admin());
create policy "Atualizar o próprio perfil" on profiles as permissive for update to public using ((auth.uid() = id));
create policy "Criar o próprio perfil" on profiles as permissive for insert to public with check ((auth.uid() = id));
create policy "Ver o próprio perfil" on profiles as permissive for select to public using ((auth.uid() = id));
create policy "Admins criam notificações" on user_notifications as permissive for insert to public with check (is_admin());
create policy "Marcar as próprias notificações como lidas" on user_notifications as permissive for update to public using ((user_id = auth.uid())) with check ((user_id = auth.uid()));
create policy "Ver as próprias notificações" on user_notifications as permissive for select to public using ((user_id = auth.uid()));

-- @@SECAO permissoes_tabelas
revoke all on public.app_config from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.app_config to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.app_config to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.app_config to service_role;
revoke all on public.estudo_banco_textos_caligrafia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_banco_textos_caligrafia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_banco_textos_caligrafia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_banco_textos_caligrafia to service_role;
revoke all on public.estudo_caderno_caligrafia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia to service_role;
revoke all on public.estudo_caderno_caligrafia_pratica from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia_pratica to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia_pratica to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_caderno_caligrafia_pratica to service_role;
revoke all on public.estudo_cargo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_cargo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_cargo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_cargo to service_role;
revoke all on public.estudo_concurso from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso to service_role;
revoke all on public.estudo_concurso_alerta from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_alerta to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_alerta to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_alerta to service_role;
revoke all on public.estudo_concurso_edital_versao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_edital_versao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_edital_versao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_concurso_edital_versao to service_role;
revoke all on public.estudo_conteudo_compartilhamento from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_compartilhamento to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_compartilhamento to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_compartilhamento to service_role;
revoke all on public.estudo_conteudo_programatico from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_programatico to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_programatico to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_conteudo_programatico to service_role;
revoke all on public.estudo_duelo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_duelo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_duelo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_duelo to service_role;
revoke all on public.estudo_fase from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase to service_role;
revoke all on public.estudo_fase_anexo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_anexo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_anexo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_anexo to service_role;
revoke all on public.estudo_fase_checklist_item from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_checklist_item to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_checklist_item to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_checklist_item to service_role;
revoke all on public.estudo_fase_comprovante from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comprovante to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comprovante to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comprovante to service_role;
revoke all on public.estudo_fase_comunicado from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comunicado to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comunicado to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_comunicado to service_role;
revoke all on public.estudo_fase_criterio from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio to service_role;
revoke all on public.estudo_fase_criterio_registro from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio_registro to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio_registro to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_criterio_registro to service_role;
revoke all on public.estudo_fase_cronograma_temas from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_cronograma_temas to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_cronograma_temas to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_cronograma_temas to service_role;
revoke all on public.estudo_fase_disciplina_curso from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_curso to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_curso to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_curso to service_role;
revoke all on public.estudo_fase_disciplina_resultado from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_resultado to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_resultado to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_disciplina_resultado to service_role;
revoke all on public.estudo_fase_discursiva_config from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_config to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_config to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_config to service_role;
revoke all on public.estudo_fase_discursiva_guia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_guia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_guia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_guia to service_role;
revoke all on public.estudo_fase_discursiva_item from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_item to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_item to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_item to service_role;
revoke all on public.estudo_fase_discursiva_zerador from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_zerador to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_zerador to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_discursiva_zerador to service_role;
revoke all on public.estudo_fase_etapa_config from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_etapa_config to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_etapa_config to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_etapa_config to service_role;
revoke all on public.estudo_fase_lembrete from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_lembrete to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_lembrete to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_lembrete to service_role;
revoke all on public.estudo_fase_passo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_passo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_passo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_passo to service_role;
revoke all on public.estudo_fase_penalidade from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_penalidade to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_penalidade to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_penalidade to service_role;
revoke all on public.estudo_fase_psico_item from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_psico_item to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_psico_item to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_psico_item to service_role;
revoke all on public.estudo_fase_recurso from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_recurso to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_recurso to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_recurso to service_role;
revoke all on public.estudo_fase_regra_aprovacao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_aprovacao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_aprovacao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_aprovacao to service_role;
revoke all on public.estudo_fase_regra_materia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_materia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_materia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_regra_materia to service_role;
revoke all on public.estudo_fase_simulado_pratico from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_simulado_pratico to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_simulado_pratico to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_simulado_pratico to service_role;
revoke all on public.estudo_fase_taf_config from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_taf_config to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_taf_config to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_taf_config to service_role;
revoke all on public.estudo_fase_tema from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema to service_role;
revoke all on public.estudo_fase_tema_pratica from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_pratica to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_pratica to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_pratica to service_role;
revoke all on public.estudo_fase_tema_redacao_modelo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_redacao_modelo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_redacao_modelo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_tema_redacao_modelo to service_role;
revoke all on public.estudo_fase_titulo_categoria from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_categoria to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_categoria to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_categoria to service_role;
revoke all on public.estudo_fase_titulo_documento from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_documento to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_documento to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fase_titulo_documento to service_role;
revoke all on public.estudo_fic_registro from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fic_registro to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fic_registro to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_fic_registro to service_role;
revoke all on public.estudo_grupo from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo to service_role;
revoke all on public.estudo_grupo_membro from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo_membro to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo_membro to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_grupo_membro to service_role;
revoke all on public.estudo_ia_chamada_log from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_ia_chamada_log to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_ia_chamada_log to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_ia_chamada_log to service_role;
revoke all on public.estudo_local_prova from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_local_prova to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_local_prova to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_local_prova to service_role;
revoke all on public.estudo_material from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_material to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_material to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_material to service_role;
revoke all on public.estudo_modelo_avaliacao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_modelo_avaliacao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_modelo_avaliacao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_modelo_avaliacao to service_role;
revoke all on public.estudo_plano from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano to service_role;
revoke all on public.estudo_plano_fase from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_fase to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_fase to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_fase to service_role;
revoke all on public.estudo_plano_materia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_materia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_materia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_plano_materia to service_role;
revoke all on public.estudo_pratica_correcao_ia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_ia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_ia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_ia to service_role;
revoke all on public.estudo_pratica_correcao_mentor from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor to service_role;
revoke all on public.estudo_pratica_correcao_mentor_analise_ia from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor_analise_ia to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor_analise_ia to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_pratica_correcao_mentor_analise_ia to service_role;
revoke all on public.estudo_questao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao to service_role;
revoke all on public.estudo_questao_alternativa from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_alternativa to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_alternativa to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_alternativa to service_role;
revoke all on public.estudo_questao_compartilhamento_direcionado from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_compartilhamento_direcionado to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_compartilhamento_direcionado to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_compartilhamento_direcionado to service_role;
revoke all on public.estudo_questao_gabarito_historico from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_gabarito_historico to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_gabarito_historico to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_gabarito_historico to service_role;
revoke all on public.estudo_questao_reporte from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_reporte to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_reporte to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_reporte to service_role;
revoke all on public.estudo_questao_resposta_real from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_resposta_real to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_resposta_real to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_resposta_real to service_role;
revoke all on public.estudo_questao_topico from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_topico to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_topico to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_questao_topico to service_role;
revoke all on public.estudo_revisao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_revisao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_revisao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_revisao to service_role;
revoke all on public.estudo_sessao from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_sessao to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_sessao to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_sessao to service_role;
revoke all on public.estudo_tentativa from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa to service_role;
revoke all on public.estudo_tentativa_pausa from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_pausa to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_pausa to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_pausa to service_role;
revoke all on public.estudo_tentativa_resposta from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_resposta to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_resposta to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.estudo_tentativa_resposta to service_role;
revoke all on public.notif_preferencias from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notif_preferencias to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notif_preferencias to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notif_preferencias to service_role;
revoke all on public.notification_queue from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notification_queue to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notification_queue to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notification_queue to service_role;
revoke all on public.profiles from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.profiles to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.profiles to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.profiles to service_role;
revoke all on public.user_notifications from public, anon, authenticated, service_role;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.user_notifications to anon;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.user_notifications to authenticated;
grant DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.user_notifications to service_role;

-- @@SECAO permissoes_funcoes
revoke all on function estudo_catalogo_auto_publicar() from public, anon, authenticated, service_role;
grant execute on function estudo_catalogo_auto_publicar() to service_role;
revoke all on function estudo_catalogo_copiar(uuid,text,text,jsonb,text[],text) from public, anon, authenticated, service_role;
grant execute on function estudo_catalogo_copiar(uuid,text,text,jsonb,text[],text) to service_role;
revoke all on function estudo_catalogo_importar(uuid,uuid[]) from public, anon, authenticated, service_role;
grant execute on function estudo_catalogo_importar(uuid,uuid[]) to authenticated;
grant execute on function estudo_catalogo_importar(uuid,uuid[]) to service_role;
revoke all on function estudo_catalogo_listar() from public, anon, authenticated, service_role;
grant execute on function estudo_catalogo_listar() to authenticated;
grant execute on function estudo_catalogo_listar() to service_role;
revoke all on function estudo_catalogo_publicar(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function estudo_catalogo_publicar(uuid,boolean) to authenticated;
grant execute on function estudo_catalogo_publicar(uuid,boolean) to service_role;
revoke all on function estudo_disparar_lembretes() from public, anon, authenticated, service_role;
grant execute on function estudo_disparar_lembretes() to service_role;
revoke all on function estudo_questoes_resolvidas(timestamp with time zone,timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function estudo_questoes_resolvidas(timestamp with time zone,timestamp with time zone) to public;
grant execute on function estudo_questoes_resolvidas(timestamp with time zone,timestamp with time zone) to anon;
grant execute on function estudo_questoes_resolvidas(timestamp with time zone,timestamp with time zone) to authenticated;
grant execute on function estudo_questoes_resolvidas(timestamp with time zone,timestamp with time zone) to service_role;
revoke all on function estudo_ranking_grupo(uuid) from public, anon, authenticated, service_role;
grant execute on function estudo_ranking_grupo(uuid) to authenticated;
grant execute on function estudo_ranking_grupo(uuid) to service_role;
revoke all on function is_admin() from public, anon, authenticated, service_role;
grant execute on function is_admin() to public;
grant execute on function is_admin() to anon;
grant execute on function is_admin() to authenticated;
grant execute on function is_admin() to service_role;
revoke all on function user_can_view_cargo(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_cargo(uuid) to public;
grant execute on function user_can_view_cargo(uuid) to anon;
grant execute on function user_can_view_cargo(uuid) to authenticated;
grant execute on function user_can_view_cargo(uuid) to service_role;
revoke all on function user_can_view_concurso(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_concurso(uuid) to public;
grant execute on function user_can_view_concurso(uuid) to anon;
grant execute on function user_can_view_concurso(uuid) to authenticated;
grant execute on function user_can_view_concurso(uuid) to service_role;
revoke all on function user_can_view_fase(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_fase(uuid) to public;
grant execute on function user_can_view_fase(uuid) to anon;
grant execute on function user_can_view_fase(uuid) to authenticated;
grant execute on function user_can_view_fase(uuid) to service_role;
revoke all on function user_can_view_grupo(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_grupo(uuid) to public;
grant execute on function user_can_view_grupo(uuid) to anon;
grant execute on function user_can_view_grupo(uuid) to authenticated;
grant execute on function user_can_view_grupo(uuid) to service_role;
revoke all on function user_can_view_questao(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_questao(uuid) to public;
grant execute on function user_can_view_questao(uuid) to anon;
grant execute on function user_can_view_questao(uuid) to authenticated;
grant execute on function user_can_view_questao(uuid) to service_role;
revoke all on function user_can_view_tentativa(uuid) from public, anon, authenticated, service_role;
grant execute on function user_can_view_tentativa(uuid) to public;
grant execute on function user_can_view_tentativa(uuid) to anon;
grant execute on function user_can_view_tentativa(uuid) to authenticated;
grant execute on function user_can_view_tentativa(uuid) to service_role;
revoke all on function user_has_estudo_module() from public, anon, authenticated, service_role;
grant execute on function user_has_estudo_module() to public;
grant execute on function user_has_estudo_module() to anon;
grant execute on function user_has_estudo_module() to authenticated;
grant execute on function user_has_estudo_module() to service_role;
revoke all on function user_tem_acesso_duelo_ao_cargo(uuid) from public, anon, authenticated, service_role;
grant execute on function user_tem_acesso_duelo_ao_cargo(uuid) to public;
grant execute on function user_tem_acesso_duelo_ao_cargo(uuid) to anon;
grant execute on function user_tem_acesso_duelo_ao_cargo(uuid) to authenticated;
grant execute on function user_tem_acesso_duelo_ao_cargo(uuid) to service_role;
revoke all on function user_tem_compartilhamento_conteudo(uuid) from public, anon, authenticated, service_role;
grant execute on function user_tem_compartilhamento_conteudo(uuid) to public;
grant execute on function user_tem_compartilhamento_conteudo(uuid) to anon;
grant execute on function user_tem_compartilhamento_conteudo(uuid) to authenticated;
grant execute on function user_tem_compartilhamento_conteudo(uuid) to service_role;

-- @@SECAO storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('estudo-arquivos', 'estudo-arquivos', true, null, null) on conflict (id) do nothing;
create policy "Qualquer autenticado lê arquivos do Estudo" on storage.objects as permissive for select to public using (((bucket_id = 'estudo-arquivos'::text) AND (auth.role() = 'authenticated'::text)));
create policy "Usuário com módulo Estudo envia arquivos" on storage.objects as permissive for insert to public with check (((bucket_id = 'estudo-arquivos'::text) AND user_has_estudo_module()));
create policy "Usuário com módulo Estudo remove seus arquivos" on storage.objects as permissive for delete to public using (((bucket_id = 'estudo-arquivos'::text) AND user_has_estudo_module() AND (owner_id = (auth.uid())::text)));

-- @@SECAO rotinas
select cron.schedule('estudo-lembretes-prazo', '7 11 * * *', 'select public.estudo_disparar_lembretes();');
