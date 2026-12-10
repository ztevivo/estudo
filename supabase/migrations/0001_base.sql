-- Estudo · 0001 — base: extensões e tabelas de apoio (avisos, erros e controle de IA).
-- Rode as migrações em ordem (0001, 0002, 0003) num projeto Supabase novo.

set check_function_bodies = off;

-- Extensões usadas pelo sistema
create extension if not exists pg_trgm with schema extensions;   -- busca aproximada por texto
create extension if not exists pgcrypto with schema extensions;  -- gen_random_bytes, crypt
create extension if not exists pg_net;                            -- chamadas HTTP feitas pelo banco (fila de e-mails)
create extension if not exists pg_cron;                           -- rotinas agendadas

-- ---------------------------------------------------------------------------
-- Catálogo e preferências de avisos (e-mail / Telegram)
-- ---------------------------------------------------------------------------
create table if not exists public.notif_tipos (
  chave text not null primary key,
  modulo text not null,
  nome text not null,
  descricao text not null,
  assunto_padrao text not null,
  titulo_padrao text not null,
  mensagem_padrao text not null,
  botao_padrao text,
  campos text[] default '{}'::text[] not null,
  fixo boolean default false not null,
  permite_resumo boolean default true not null,
  ordem integer default 0 not null
);

create table if not exists public.notif_textos (
  user_id uuid not null references auth.users(id) on delete cascade,
  chave text not null references public.notif_tipos(chave) on delete cascade,
  assunto text,
  titulo text,
  mensagem text,
  botao text,
  updated_at timestamp with time zone default now() not null,
  primary key (user_id, chave),
  constraint notif_textos_check check ((coalesce(length(assunto), 0) <= 200) and (coalesce(length(titulo), 0) <= 200)
    and (coalesce(length(mensagem), 0) <= 2000) and (coalesce(length(botao), 0) <= 40))
);

create table if not exists public.notif_config (
  user_id uuid not null primary key references auth.users(id) on delete cascade,
  hora_resumo smallint default 8 not null check (hora_resumo >= 0 and hora_resumo <= 23),
  ultimo_resumo date,
  updated_at timestamp with time zone default now() not null
);

create table if not exists public.notif_telegram (
  user_id uuid not null primary key references auth.users(id) on delete cascade,
  chat_id bigint unique,
  nome_telegram text,
  ativo boolean default false not null,
  vinculado_em timestamp with time zone,
  codigo text unique,
  codigo_expira timestamp with time zone,
  updated_at timestamp with time zone default now() not null
);

-- ---------------------------------------------------------------------------
-- Erros do app (telas e servidor), agrupados por assinatura
-- ---------------------------------------------------------------------------
create table if not exists public.app_erros (
  id uuid default gen_random_uuid() not null primary key,
  assinatura text not null,
  origem text not null check (origem = any (array['tela', 'console', 'promessa', 'servidor', 'edge', 'rotina'])),
  modulo text,
  rota text,
  mensagem text not null,
  detalhe text,
  contexto jsonb,
  user_agent text,
  ultimo_usuario uuid,
  usuarios uuid[] default '{}'::uuid[] not null,
  ocorrencias integer default 1 not null,
  primeira_vez timestamp with time zone default now() not null,
  ultima_vez timestamp with time zone default now() not null,
  status text default 'novo' not null check (status = any (array['novo', 'visto', 'resolvido', 'ignorado'])),
  status_em timestamp with time zone,
  nota text
);
create unique index if not exists app_erros_aberto_uk on public.app_erros (assinatura) where (status = any (array['novo', 'visto']));
create index if not exists app_erros_ultima_idx on public.app_erros (ultima_vez desc);

-- ---------------------------------------------------------------------------
-- Controle de IA e de provedores de busca (liga/desliga e contadores)
-- ---------------------------------------------------------------------------
create table if not exists public.ia_funcoes (
  chave text not null primary key,
  modulo text not null,
  nome text not null,
  descricao text,
  rota text,
  provedor text default 'gemini' not null,
  usa_busca boolean default false not null,
  ativa boolean default true not null,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.ia_chamadas_log (
  id uuid default gen_random_uuid() not null primary key,
  funcao_chave text not null,
  modulo text not null,
  provedor text default 'gemini' not null,
  modelo text,
  status integer,
  sucesso boolean default false not null,
  com_busca boolean default false not null,
  quota_id text,
  retry_segundos integer,
  mensagem text,
  duracao_ms integer,
  user_id uuid,
  empresa_id uuid,
  created_at timestamp with time zone default now() not null
);
create index if not exists ia_chamadas_log_funcao_data on public.ia_chamadas_log (funcao_chave, created_at desc);
create index if not exists ia_chamadas_log_modulo_data on public.ia_chamadas_log (modulo, created_at desc);

-- Liga/desliga e contadores de cada uso de IA (Gemini) por tipo de dado: sem linha = liberada.
-- (O nome da tabela vem do sistema de origem; o código do Estudo usa este nome.)
create table if not exists public.investimento_fontes_captura (
  id uuid default gen_random_uuid() not null primary key,
  nome text not null,
  tipo_dado text not null,
  prioridade integer default 1 not null,
  ativa boolean default true not null,
  sucessos_hoje integer default 0 not null,
  erros_hoje integer default 0 not null,
  atualizado_em timestamp with time zone default now(),
  total_sucessos_historico bigint default 0 not null,
  total_erros_historico bigint default 0 not null,
  limite numeric,
  limite_janela text check (limite_janela = any (array['dia', 'mes'])),
  unique (nome, tipo_dado)
);
