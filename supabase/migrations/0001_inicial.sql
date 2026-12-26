-- Trocado: tabelas, regras de acesso e vínculo com o WhatsApp.
create table public.contas (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, nome text not null check (length(nome) between 1 and 60), saldo_inicial numeric(14,2) not null default 0, criado_em timestamptz not null default now());
create table public.cartoes (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, nome text not null check (length(nome) between 1 and 60), limite numeric(14,2) not null default 0 check (limite >= 0), dia_fechamento int not null check (dia_fechamento between 1 and 31), dia_vencimento int not null check (dia_vencimento between 1 and 31), criado_em timestamptz not null default now());
create table public.movimentos (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tipo text not null check (tipo in ('despesa','receita')), data date not null, vencimento date, descricao text not null check (length(descricao) between 1 and 200), contraparte text not null default '',
  categoria text not null, subcategoria text not null default '', valor numeric(14,2) not null check (valor > 0), forma text not null default '',
  conta_id uuid references public.contas on delete set null, cartao_id uuid references public.cartoes on delete restrict, parcelas int not null default 1 check (parcelas between 1 and 72),
  status text not null default 'pago' check (status in ('pago','pendente')), repete text not null default 'nenhuma' check (repete in ('nenhuma','mensal')), dia_repeticao int check (dia_repeticao between 1 and 31),
  observacoes text not null default '', origem text not null default 'app' check (origem in ('app','whatsapp')), criado_em timestamptz not null default now());
create index movimentos_user_data on public.movimentos (user_id, data desc);
create index movimentos_conta on public.movimentos (conta_id);
create index movimentos_cartao on public.movimentos (cartao_id);
create table public.pagamentos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, cartao_id uuid not null references public.cartoes on delete cascade, mes date not null, valor numeric(14,2) not null check (valor > 0), data date not null, conta_id uuid references public.contas on delete set null, criado_em timestamptz not null default now());
create index pagamentos_cartao on public.pagamentos (cartao_id);
create index pagamentos_conta on public.pagamentos (conta_id);
create index pagamentos_user on public.pagamentos (user_id);
create table public.orcamentos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, categoria text not null, limite numeric(14,2) not null check (limite >= 0), criado_em timestamptz not null default now(), unique (user_id, categoria));
create table public.dividas (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, credor text not null, descricao text not null default '', valor_parcela numeric(14,2) not null check (valor_parcela > 0), total_parcelas int not null check (total_parcelas > 0), parcelas_pagas int not null default 0 check (parcelas_pagas >= 0 and parcelas_pagas <= total_parcelas), juros_mes numeric(7,4) not null default 0, dia_vencimento int check (dia_vencimento between 1 and 31), criado_em timestamptz not null default now());
create table public.investimentos (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, nome text not null, faixa text not null check (faixa in ('rf_diaria','rf_curto','rf_medio','rf_longo','fiis','etfs','acoes')), instituicao text not null default '', aplicado numeric(14,2) not null default 0 check (aplicado >= 0), atual numeric(14,2) not null default 0 check (atual >= 0), vencimento date, criado_em timestamptz not null default now());
create table public.metas (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, faixa text not null, percentual numeric(5,2) not null check (percentual between 0 and 100), criado_em timestamptz not null default now(), unique (user_id, faixa));
create table public.regras (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade, palavra text not null check (length(palavra) between 2 and 60), categoria text not null, subcategoria text not null default '', criado_em timestamptz not null default now(), unique (user_id, palavra));

do $$ declare t text; begin
  foreach t in array array['contas','cartoes','movimentos','pagamentos','orcamentos','dividas','investimentos','metas','regras'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy dono on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop; end $$;

-- WhatsApp: a pessoa lê e remove o próprio vínculo. Só a função do servidor cria vínculos e grava mensagens.
create table public.whatsapp_vinculos (telefone text primary key, user_id uuid not null references auth.users on delete cascade, criado_em timestamptz not null default now());
create index whatsapp_vinculos_user on public.whatsapp_vinculos (user_id);
create table public.whatsapp_codigos (user_id uuid primary key references auth.users on delete cascade, codigo text not null unique, expira_em timestamptz not null);
create table public.whatsapp_mensagens (id text primary key, user_id uuid references auth.users on delete cascade, texto text, resposta text, movimento_id uuid references public.movimentos on delete set null, erro text, criado_em timestamptz not null default now());
create index whatsapp_mensagens_user on public.whatsapp_mensagens (user_id, criado_em desc);
create index whatsapp_mensagens_mov on public.whatsapp_mensagens (movimento_id);
alter table public.whatsapp_vinculos enable row level security;
alter table public.whatsapp_codigos enable row level security;
alter table public.whatsapp_mensagens enable row level security;
revoke all on public.whatsapp_vinculos, public.whatsapp_codigos, public.whatsapp_mensagens from anon, authenticated;
grant select, delete on public.whatsapp_vinculos to authenticated;
grant select on public.whatsapp_mensagens to authenticated;
grant all on public.whatsapp_vinculos, public.whatsapp_codigos, public.whatsapp_mensagens to service_role;
create policy dono_le on public.whatsapp_vinculos for select to authenticated using (user_id = (select auth.uid()));
create policy dono_remove on public.whatsapp_vinculos for delete to authenticated using (user_id = (select auth.uid()));
create policy dono_le on public.whatsapp_mensagens for select to authenticated using (user_id = (select auth.uid()));

-- Código de vínculo: 8 caracteres, vale 10 minutos.
create function public.gerar_codigo_whatsapp() returns text language plpgsql security definer set search_path = '' as $$
declare letras constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'); c text := ''; i int;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para gerar o código'; end if;
  foreach i in array array[0,1,2,3,4,5,10,11] loop c := c || substr(letras, 1 + get_byte(b, i) % 32, 1); end loop;
  insert into public.whatsapp_codigos (user_id, codigo, expira_em) values (auth.uid(), c, now() + interval '10 minutes')
    on conflict (user_id) do update set codigo = excluded.codigo, expira_em = excluded.expira_em;
  return c;
end $$;
revoke all on function public.gerar_codigo_whatsapp() from public, anon;
grant execute on function public.gerar_codigo_whatsapp() to authenticated;
