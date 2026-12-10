# Estudo

Sistema de código aberto para quem **estuda para concursos públicos**: edital, cargos e etapas, conteúdo
programático, banco de questões, treinos e simulados, redação e caligrafia, desempenho e grupos de estudo —
tudo em português.

Feito com **Next.js 14**, **Supabase** (Postgres + Auth + Storage + Edge Functions) e **Tailwind CSS**.
Licença **MIT**: use, copie e modifique à vontade.

## O que ele faz

- **Concursos e cargos** — edital, retificações, locais de prova, vagas e salário; um ou vários cargos por concurso.
- **Fluxo do concurso** — todas as etapas em ordem (inscrição, provas, discursiva, TAF, exames médicos,
  psicológica, investigação social, heteroidentificação, títulos, curso de formação, nomeação e posse), com
  prazos, checklist de documentos, anexos e lembretes por e-mail/Telegram.
- **Conteúdo programático** — matérias e tópicos em árvore, importação por texto, cópia e compartilhamento.
- **Banco de questões** — questões próprias ou avulsas, texto de apoio, imagens, gabarito oficial e comentado,
  importação de prova inteira (PDF, imagem ou Markdown) com IA, reporte de erro e acervo compartilhado.
- **Treinos e simulados** — cronômetro, pausas, revisão e resultado por matéria e tópico.
- **Discursiva** — regras do edital, temas cotados, correção de redação com IA, redação modelo, conferência da
  correção do mentor e treino de caligrafia (com cadernos em PDF).
- **Plano de estudos e revisões** — metas por matéria e revisões espaçadas.
- **Desempenho** — acertos por matéria, tópico e período; recorrência dos assuntos que mais caem.
- **Grupos e duelos** — grupos de estudo, ranking e duelos de questões entre colegas.
- **Catálogo de concursos** — o admin publica concursos prontos; qualquer pessoa importa uma cópia.
- **Avisos** — sino no app, e-mail (Brevo) e Telegram, com resumo diário e textos personalizáveis.

## Como instalar

### 1. Supabase

1. Crie um projeto em [supabase.com](https://supabase.com) (o plano gratuito serve para começar).
2. Rode as migrações **em ordem** no *SQL Editor* (ou com a CLI: `supabase db push`):
   1. `supabase/migrations/0001_base.sql`
   2. `supabase/migrations/0002_estrutura.sql` (é grande — se o editor reclamar, use a CLI)
   3. `supabase/migrations/0003_ajustes.sql`
3. Em *Authentication → Providers*, deixe o **Email** ligado. Em *Authentication → URL Configuration*,
   coloque o endereço do seu site em *Site URL* (e `https://seu-site/reset-password` nas *Redirect URLs*).
4. **A primeira conta criada vira administradora** (pode publicar concursos no catálogo e ver os reportes de
   questões em `/admin`). Para criar contas, use *Authentication → Users → Add user* (ou deixe o cadastro aberto).

### 2. O site (Next.js)

```bash
npm install
cp .env.example .env.local   # preencha com os dados do seu projeto Supabase
npm run dev                  # http://localhost:3000
```

Variáveis em [`.env.example`](.env.example). Só `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
e `SUPABASE_SERVICE_ROLE_KEY` são obrigatórias. Sem `GEMINI_API_KEY` o sistema funciona, mas sem as funções de IA
(converter prova, corrigir redação, gabarito comentado, sugerir tópico, caligrafia…).

Para publicar, a forma mais simples é a [Vercel](https://vercel.com): importe o repositório, cadastre as mesmas
variáveis e pronto.

### 3. Rotina automática (já vem pronta)

A migração 0002 agenda no `pg_cron` a rotina diária `estudo-lembretes-prazo`, que cria os lembretes das etapas
(sino e e-mail) conforme a antecedência que cada pessoa escolheu.

### 4. E-mails e Telegram (opcional)

Os avisos entram na tabela `notification_queue` e são enviados pela Edge Function
`supabase/functions/notification-queue-processor`:

1. Publique a função: `supabase functions deploy notification-queue-processor`.
2. Nos *Secrets* das Edge Functions, cadastre `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `APP_URL`
   (e, se quiser, `BREVO_SENDER_NAME` e `TELEGRAM_BOT_TOKEN`).
3. Para a rotina de 5 em 5 minutos chamar a função, guarde dois segredos no Vault (SQL Editor):

   ```sql
   select vault.create_secret('https://SEU-PROJETO.supabase.co', 'project_url');
   select vault.create_secret('SUA-SERVICE-ROLE-KEY', 'cron_service_role_key');
   ```

**Telegram:** crie um bot no @BotFather, coloque `TELEGRAM_BOT_TOKEN` e `TELEGRAM_WEBHOOK_SECRET` nas
variáveis do site e da Edge Function e, logado no app, vá em *Configurações → Notificações → Telegram*
para registrar o bot e ligar o seu chat.

## Estrutura

```
src/app/estudo/           telas do sistema (concursos, cargos, etapas, questões, simulados, grupos…)
src/app/api/estudo/       rotas de servidor (IA, compartilhamentos, importações)
src/app/admin/            reportes de erro nas questões (só administradores)
src/components/estudo/    componentes das telas
src/lib/estudo/           regras (notas, cronogramas, leitura de provas em Markdown, PDFs de caligrafia)
src/lib/supabase/estudo*  acesso ao banco
supabase/migrations/      banco completo (tabelas estudo_*, funções, regras de acesso, rotina)
supabase/functions/       envio de e-mails e Telegram
```

As regras de acesso (RLS) ficam no banco: cada pessoa só vê os próprios concursos, questões e tentativas, mais
o que foi compartilhado com ela (grupos, duelos, acervo e catálogo).

## Licença

[MIT](LICENSE).
