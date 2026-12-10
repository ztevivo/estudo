-- Estudo · 0003 — ajustes para o sistema rodar sozinho: acesso, cadastro de usuários, avisos,
-- erros, controle de IA, fotos de perfil e rotina da fila de e-mails.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Acesso: qualquer pessoa com conta usa o Estudo (cada pessoa vê os próprios concursos;
-- grupos, duelos e compartilhamentos liberam o resto).
-- ---------------------------------------------------------------------------
create or replace function public.user_has_estudo_module()
returns boolean
language sql stable security definer
set search_path to 'public'
as $$
  select auth.uid() is not null;
$$;

-- Cadastro: cria o perfil de quem entra. A PRIMEIRA conta criada vira administradora.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path to 'public'
as $$
begin
  insert into public.profiles (id, display_name, email, role)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
    new.email,
    case when exists (select 1 from public.profiles) then 'user' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Regras de acesso das tabelas base (perfis, avisos no sino, preferências e fila de e-mails)
-- ---------------------------------------------------------------------------
-- Quem não é admin não muda papel (admin/user), plano nem status da conta — nem o próprio.
create or replace function public.profiles_protege_papel()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if current_user not in ('authenticated', 'anon') or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.role := 'user';
    new.plan := 'free';
    new.plan_status := 'active';
  elsif new.role is distinct from old.role
     or new.plan is distinct from old.plan
     or new.plan_status is distinct from old.plan_status then
    raise exception 'Só um administrador pode mudar papel, plano ou status da conta.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protege_papel on public.profiles;
create trigger profiles_protege_papel before insert or update on public.profiles
  for each row execute function public.profiles_protege_papel();
-- (As regras de perfis, avisos do sino, preferências e fila vêm da 0002.) A pessoa pode apagar os próprios avisos:
drop policy if exists notificacoes_apagar on public.user_notifications;
create policy notificacoes_apagar on public.user_notifications for delete to authenticated using (user_id = auth.uid());

-- app_config: só o banco (funções) e o servidor leem; sem regra para a tela.
revoke all on public.app_config from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------------
create or replace function public.find_user_id_by_email(lookup_email text)
returns uuid
language sql security definer
set search_path to 'public'
as $$
  select id from auth.users where email = lookup_email limit 1;
$$;

create or replace function public.buscar_perfil_publico_por_email(lookup_email text)
returns table(user_id uuid, display_name text, avatar_url text, email text)
language plpgsql security definer
set search_path to 'public'
as $$
begin
  return query
    select p.id, p.display_name, p.avatar_url, p.email
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email = lookup_email
    limit 1;
end;
$$;

-- Nomes e fotos dos colegas de grupo/duelo.
create or replace function public.buscar_perfis_publicos_por_ids(ids uuid[])
returns table(user_id uuid, display_name text, avatar_url text, email text)
language plpgsql security definer
set search_path to 'public'
as $$
begin
  return query
    select p.id, p.display_name, p.avatar_url, p.email
    from public.profiles p
    where p.id = any(ids);
end;
$$;

create or replace function public.increment_fonte_captura(p_nome text, p_tipo_dado text, p_campo text)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if p_campo = 'sucessos_hoje' then
    update public.investimento_fontes_captura
    set sucessos_hoje = sucessos_hoje + 1, atualizado_em = now()
    where nome = p_nome and tipo_dado = p_tipo_dado;
  elsif p_campo = 'erros_hoje' then
    update public.investimento_fontes_captura
    set erros_hoje = erros_hoje + 1, atualizado_em = now()
    where nome = p_nome and tipo_dado = p_tipo_dado;
  end if;
end;
$$;

create or replace function public.notif_meus_emails(p_limite integer default 30)
returns table(id uuid, chave text, status text, assunto text, created_at timestamp with time zone, sent_at timestamp with time zone)
language sql stable security definer
set search_path to 'public'
as $$
  select q.id, coalesce(q.chave, q.type), q.status,
         coalesce(q.payload ->> 'titulo', q.payload ->> 'subject', q.payload ->> 'message', q.type),
         q.created_at, q.sent_at
  from notification_queue q
  where lower(q.recipient_email) = lower((select email from auth.users where id = auth.uid()))
  order by q.created_at desc
  limit least(greatest(p_limite, 1), 100);
$$;

create or replace function public.notif_telegram_ativar(p_ativo boolean)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  update public.notif_telegram set ativo = p_ativo and chat_id is not null, updated_at = now() where user_id = auth.uid();
end $$;

create or replace function public.notif_telegram_codigo()
returns text
language plpgsql security definer
set search_path to 'public'
as $$
declare v_codigo text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta.'; end if;
  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.notif_telegram (user_id, codigo, codigo_expira, updated_at)
  values (auth.uid(), v_codigo, now() + interval '15 minutes', now())
  on conflict (user_id) do update set codigo = excluded.codigo, codigo_expira = excluded.codigo_expira, updated_at = now();
  return v_codigo;
end $$;

create or replace function public.notif_telegram_desvincular()
returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  update public.notif_telegram set chat_id = null, nome_telegram = null, ativo = false, vinculado_em = null, codigo = null, codigo_expira = null, updated_at = now()
  where user_id = auth.uid();
end $$;

-- Só o servidor (service_role) usa: liga e-mails da fila às contas.
create or replace function public.notif_usuarios_por_email(p_emails text[])
returns table(email text, user_id uuid, nome text)
language sql stable security definer
set search_path to 'public'
as $$
  select lower(u.email), u.id, coalesce(p.display_name, u.raw_user_meta_data ->> 'full_name', split_part(u.email, '@', 1))
  from auth.users u left join public.profiles p on p.id = u.id
  where coalesce(auth.role(), '') not in ('anon', 'authenticated')
    and lower(u.email) = any (select lower(x) from unnest(p_emails) x);
$$;

create or replace function public.registrar_erro_app(p_origem text, p_mensagem text, p_modulo text default null, p_rota text default null,
  p_detalhe text default null, p_contexto jsonb default null, p_user_agent text default null)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_msg text := left(coalesce(nullif(trim(p_mensagem), ''), '(sem mensagem)'), 1000);
  v_ass text;
  v_ctx jsonb := case when p_contexto is null or length(p_contexto::text) > 4000 then null else p_contexto end;
begin
  if p_origem not in ('tela', 'console', 'promessa', 'servidor', 'edge', 'rotina') then return; end if;
  -- Freio: no máximo 60 registros por pessoa (ou anônimos juntos) por minuto.
  if (select count(*) from public.app_erros
      where ultima_vez > now() - interval '1 minute'
        and ultimo_usuario is not distinct from v_uid) >= 60 then
    return;
  end if;
  v_ass := md5(p_origem || '|' || coalesce(p_modulo, '') || '|' ||
    regexp_replace(lower(v_msg), '[0-9a-f]{8}-[0-9a-f-]{27}|[0-9]+', '#', 'g'));

  update public.app_erros set
    ocorrencias = ocorrencias + 1,
    ultima_vez = now(),
    rota = coalesce(left(p_rota, 300), rota),
    detalhe = coalesce(left(p_detalhe, 4000), detalhe),
    contexto = coalesce(v_ctx, contexto),
    user_agent = coalesce(left(p_user_agent, 300), user_agent),
    ultimo_usuario = v_uid,
    usuarios = case when v_uid is null or v_uid = any(usuarios) or cardinality(usuarios) >= 20 then usuarios else usuarios || v_uid end
  where assinatura = v_ass and status in ('novo', 'visto');

  if not found then
    insert into public.app_erros (assinatura, origem, modulo, rota, mensagem, detalhe, contexto, user_agent, ultimo_usuario, usuarios)
    values (v_ass, p_origem, left(p_modulo, 60), left(p_rota, 300), v_msg, left(p_detalhe, 4000), v_ctx, left(p_user_agent, 300),
            v_uid, case when v_uid is null then '{}'::uuid[] else array[v_uid] end)
    on conflict (assinatura) where status in ('novo', 'visto') do update set
      ocorrencias = app_erros.ocorrencias + 1, ultima_vez = now();
  end if;
end;
$$;

revoke all on function public.find_user_id_by_email(text) from public, anon;
revoke all on function public.buscar_perfil_publico_por_email(text) from public, anon;
revoke all on function public.buscar_perfis_publicos_por_ids(uuid[]) from public, anon;
revoke all on function public.increment_fonte_captura(text, text, text) from public, anon, authenticated;
revoke all on function public.notif_meus_emails(integer) from public, anon;
revoke all on function public.notif_telegram_ativar(boolean) from public, anon;
revoke all on function public.notif_telegram_codigo() from public, anon;
revoke all on function public.notif_telegram_desvincular() from public, anon;
revoke all on function public.notif_usuarios_por_email(text[]) from public, anon, authenticated;
grant execute on function public.find_user_id_by_email(text) to authenticated;
grant execute on function public.buscar_perfil_publico_por_email(text) to authenticated;
grant execute on function public.buscar_perfis_publicos_por_ids(uuid[]) to authenticated;
grant execute on function public.notif_meus_emails(integer) to authenticated;
grant execute on function public.notif_telegram_ativar(boolean) to authenticated;
grant execute on function public.notif_telegram_codigo() to authenticated;
grant execute on function public.notif_telegram_desvincular() to authenticated;
grant execute on function public.registrar_erro_app(text, text, text, text, text, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Segurança das tabelas da 0001
-- ---------------------------------------------------------------------------
alter table public.app_erros enable row level security;
alter table public.ia_chamadas_log enable row level security;
alter table public.ia_funcoes enable row level security;
alter table public.investimento_fontes_captura enable row level security;
alter table public.notif_config enable row level security;
alter table public.notif_telegram enable row level security;
alter table public.notif_textos enable row level security;
alter table public.notif_tipos enable row level security;

create policy app_erros_admin_alterar on public.app_erros for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy app_erros_admin_apagar on public.app_erros for delete to authenticated using (public.is_admin());
create policy app_erros_admin_ver on public.app_erros for select to authenticated using (public.is_admin());
create policy ia_chamadas_admin_ver on public.ia_chamadas_log for select to authenticated using (public.is_admin());
create policy ia_funcoes_admin on public.ia_funcoes for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy fontes_captura_admin on public.investimento_fontes_captura for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy notif_config_alterar on public.notif_config for update to authenticated using (user_id = auth.uid());
create policy notif_config_inserir on public.notif_config for insert to authenticated with check (user_id = auth.uid());
create policy notif_config_ver on public.notif_config for select to authenticated using (user_id = auth.uid());
create policy notif_tg_ver on public.notif_telegram for select to authenticated using (user_id = (select auth.uid()));
create policy notif_textos_alterar on public.notif_textos for update to authenticated using (user_id = auth.uid());
create policy notif_textos_inserir on public.notif_textos for insert to authenticated with check (user_id = auth.uid());
create policy notif_textos_ver on public.notif_textos for select to authenticated using (user_id = auth.uid());
create policy notif_tipos_ver on public.notif_tipos for select to authenticated using (true);

-- Preferências de aviso apontam para o catálogo.
alter table public.notif_preferencias drop constraint if exists notif_preferencias_chave_fkey;
alter table public.notif_preferencias add constraint notif_preferencias_chave_fkey foreign key (chave) references public.notif_tipos(chave) on delete cascade;

-- ---------------------------------------------------------------------------
-- Catálogo de avisos e de funções de IA
-- ---------------------------------------------------------------------------
insert into public.notif_tipos (chave, modulo, nome, descricao, assunto_padrao, titulo_padrao, mensagem_padrao, botao_padrao, campos, fixo, permite_resumo, ordem) values
  ('estudo.lembrete', 'estudo', 'Lembretes de prazo', 'Prazos das etapas dos concursos (inscrição, boleto, prova…).', 'Lembrete de prazo — {titulo}', '{titulo}', '{mensagem}', 'Abrir a etapa', '{nome,titulo,mensagem,data}', false, true, 30),
  ('geral.aviso', 'geral', 'Outros avisos', 'Avisos sem categoria.', 'Estudo — {titulo}', '{titulo}', '{mensagem}', 'Abrir o Estudo', '{nome,titulo,mensagem,data}', false, true, 99)
on conflict (chave) do nothing;

insert into public.ia_funcoes (chave, modulo, nome, descricao, rota, provedor, usa_busca, ativa) values
  ('estudo.analisar-caligrafia', 'estudo', 'Analisar caligrafia (foto)', 'Analisa a foto da letra do aluno e aponta melhorias.', 'analisar-caligrafia', 'gemini', false, true),
  ('estudo.analisar-correcao-mentor', 'estudo', 'Conferir correção do mentor', 'IA corrige sem ver o mentor e depois compara as duas correções.', 'analisar-correcao-mentor', 'gemini', false, true),
  ('estudo.converter-prova', 'estudo', 'Converter prova em questões', 'Transforma a prova (PDF/imagem/texto) em questões do banco.', 'converter-prova', 'gemini', false, true),
  ('estudo.corrigir-redacao-ia', 'estudo', 'Corrigir redação com IA', 'Corrige a redação do aluno pelos critérios da banca.', 'corrigir-redacao-ia', 'gemini', false, true),
  ('estudo.gerar-banco-textos-caligrafia', 'estudo', 'Gerar banco de textos de caligrafia', 'Gera o lote semanal de textos para treinar caligrafia.', 'gerar-banco-textos-caligrafia', 'gemini', false, true),
  ('estudo.gerar-gabarito-comentado', 'estudo', 'Gerar gabarito comentado', 'Comenta a resposta certa de uma questão.', 'gerar-gabarito-comentado', 'gemini', false, true),
  ('estudo.gerar-redacao-modelo', 'estudo', 'Gerar redação modelo', 'Escreve uma redação-modelo sugerida (não é gabarito oficial).', 'gerar-redacao-modelo', 'gemini', false, true),
  ('estudo.gerar-redacao-treino-caligrafia', 'estudo', 'Gerar redação de treino de caligrafia', 'Escreve a redação usada no treino de caligrafia.', 'gerar-redacao-treino-caligrafia', 'gemini', false, true),
  ('estudo.gerar-temas-discursiva', 'estudo', 'Sugerir temas da discursiva', 'Sugere temas prováveis da discursiva usando a busca Google.', 'gerar-temas-discursiva', 'gemini', true, true),
  ('estudo.importar-regras-edital', 'estudo', 'Importar regras do edital', 'Lê o edital (Markdown/texto) e extrai as regras da prova discursiva do cargo.', 'importar-regras-edital', 'gemini', false, true),
  ('estudo.revisar-redacao-treino-caligrafia', 'estudo', 'Revisar redação de treino de caligrafia', 'Segunda passada que revisa a redação gerada para o treino.', 'gerar-redacao-treino-caligrafia', 'gemini', false, true),
  ('estudo.sugerir-topico', 'estudo', 'Sugerir tópico da questão', 'Sugere em qual tópico do conteúdo programático a questão se encaixa.', 'sugerir-topico', 'gemini', false, true),
  ('estudo.transcrever-redacao-foto', 'estudo', 'Transcrever redação manuscrita (foto)', 'Lê a foto da redação escrita à mão e transcreve o texto.', 'transcrever-redacao-foto', 'gemini', false, true)
on conflict (chave) do nothing;
-- ---------------------------------------------------------------------------
-- Imagens (fotos de perfil, concursos, cargos e questões): bucket público; cada pessoa grava só na própria pasta
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true) on conflict (id) do nothing;
drop policy if exists avatars_enviar on storage.objects;
create policy avatars_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Fila de e-mails/Telegram: chama a Edge Function notification-queue-processor a cada 5 min.
-- Precisa de dois segredos no Vault (veja o README): project_url e cron_service_role_key.
-- Sem eles a rotina não faz nada.
-- ---------------------------------------------------------------------------
select cron.schedule('notificacoes-fila', '*/5 * * * *', $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notification-queue-processor',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb, timeout_milliseconds := 60000
  )
  where exists (select 1 from vault.decrypted_secrets where name = 'project_url')
    and exists (select 1 from vault.decrypted_secrets where name = 'cron_service_role_key');
$cron$);
