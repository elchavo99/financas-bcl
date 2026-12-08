-- Finanças BCL — schema inicial. Valores em centavos (bigint). Mês = 'YYYY-MM'.

create table households (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  criado_em timestamptz not null default now()
);

create table membros (
  household_id uuid not null references households on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  papel text not null check (papel in ('dono','acompanhante')),
  primary key (household_id, user_id)
);

-- convites por e-mail: quando a pessoa entra pela 1ª vez, vira membro
create table convites (
  household_id uuid not null references households on delete cascade,
  email text not null,
  papel text not null check (papel in ('dono','acompanhante')),
  primary key (household_id, email)
);

create or replace function eh_membro(h uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from membros where household_id = h and user_id = auth.uid())
$$;

create table rendas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  nome text not null, valor bigint not null default 0 check (valor >= 0),
  garantida boolean not null default true, ordem int not null default 0, ativo boolean not null default true
);

create table grupos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  nome text not null,
  tipo text not null default 'escolha' check (tipo in ('essencial','escolha')),
  fixo boolean not null default false,
  poupanca boolean not null default false,
  ordem int not null default 0, arquivado boolean not null default false
);

-- teto versionado: vale a partir de 'desde' até o próximo registro
create table tetos (
  grupo_id uuid not null references grupos on delete cascade,
  desde text not null check (desde ~ '^\d{4}-\d{2}$'),
  valor bigint not null check (valor >= 0),
  primary key (grupo_id, desde)
);

create table lancamentos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  grupo_id uuid references grupos on delete set null,
  valor bigint not null check (valor > 0),
  descricao text, data date not null,
  mes text generated always as (extract(year from data)::int::text || '-' || lpad(extract(month from data)::int::text, 2, '0')) stored,
  origem text not null default 'manual' check (origem in ('manual','import','open_finance')),
  external_id text,
  criado_por uuid references auth.users, criado_em timestamptz not null default now(),
  unique (household_id, origem, external_id)
);
create index on lancamentos (household_id, mes);

create table divida_banco (
  household_id uuid primary key references households on delete cascade,
  total bigint not null default 0, meses int not null default 12 check (meses between 1 and 60),
  inicio text not null check (inicio ~ '^\d{4}-\d{2}$')
);

create table contas_pagar (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  credor text not null, valor bigint not null check (valor > 0), descricao text,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  pago boolean not null default false, pago_em date,
  criado_por uuid references auth.users, criado_em timestamptz not null default now()
);

create table a_receber (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  descricao text, valor bigint not null check (valor > 0),
  mes text not null check (mes ~ '^\d{4}-\d{2}$')
);

create table extras_mes (
  household_id uuid not null references households on delete cascade,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  entra bigint not null default 0, sai bigint not null default 0, nota text,
  primary key (household_id, mes)
);

create table saldos (
  household_id uuid primary key references households on delete cascade,
  carteira bigint not null default 0, banco bigint not null default 0,
  atualizado_em timestamptz not null default now(), atualizado_por uuid references auth.users
);

create table config (
  household_id uuid primary key references households on delete cascade,
  meta_reserva bigint not null default 0,
  antecipar_com_extra boolean not null default true
);

-- RLS: só membros do household leem e escrevem
do $$ declare t text; begin
  foreach t in array array['rendas','grupos','lancamentos','divida_banco','contas_pagar','a_receber','extras_mes','saldos','config'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy membro_%1$s on %1$I for all using (eh_membro(household_id)) with check (eh_membro(household_id))', t);
  end loop;
end $$;

alter table tetos enable row level security;
create policy membro_tetos on tetos for all
  using (exists (select 1 from grupos g where g.id = grupo_id and eh_membro(g.household_id)))
  with check (exists (select 1 from grupos g where g.id = grupo_id and eh_membro(g.household_id)));

alter table households enable row level security;
create policy membro_households on households for select using (eh_membro(id));

alter table membros enable row level security;
create policy ve_membros on membros for select using (eh_membro(household_id));

alter table convites enable row level security; -- só o service role mexe

-- ao logar pela 1ª vez, aceita convites pendentes do e-mail
create or replace function aceitar_convites() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into membros (household_id, user_id, papel)
  select c.household_id, auth.uid(), c.papel from convites c
  where lower(c.email) = lower(auth.jwt() ->> 'email')
  on conflict do nothing;
  delete from convites where lower(email) = lower(auth.jwt() ->> 'email');
end $$;
grant execute on function aceitar_convites() to authenticated;

-- realtime para os dois verem na hora
alter publication supabase_realtime add table lancamentos, contas_pagar, saldos, grupos, tetos, rendas;
