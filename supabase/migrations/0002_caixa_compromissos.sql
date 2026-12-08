-- v2: contas com saldo calculado, movimentos (extrato) e compromissos com parcelas.

create table contas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  nome text not null,
  tipo text not null default 'banco' check (tipo in ('carteira','banco')),
  saldo_inicial bigint not null default 0,
  saldo_desde date not null default current_date, -- movimentos antes desta data não mexem no saldo
  ordem int not null default 0, arquivada boolean not null default false
);

create table compromissos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  tipo text not null check (tipo in ('acordo','pessoa','parcelado','fiado','emprestimo')),
  credor text not null,
  descricao text,
  grupo_id uuid references grupos on delete set null, -- parcelado/fiado: conta no orçamento do grupo no mês de cada parcela
  total bigint not null check (total > 0),
  criado_por uuid references auth.users, criado_em timestamptz not null default now()
);

create table parcelas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  compromisso_id uuid not null references compromissos on delete cascade,
  numero int not null,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  valor bigint not null check (valor > 0)
);
create index on parcelas (household_id, mes);

create table movimentos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households on delete cascade,
  tipo text not null check (tipo in ('gasto','renda','extra','emprestimo','pagamento','transferencia','ajuste')),
  conta_id uuid references contas on delete restrict,        -- de onde sai / onde entra
  conta_destino_id uuid references contas on delete restrict, -- só transferência
  valor bigint not null check (valor <> 0),                   -- sempre positivo, exceto ajuste (pode ser negativo)
  data date not null,
  mes text generated always as (extract(year from data)::int::text || '-' || lpad(extract(month from data)::int::text, 2, '0')) stored,
  grupo_id uuid references grupos on delete set null,         -- gasto
  renda_id uuid references rendas on delete set null,         -- renda
  parcela_id uuid references parcelas on delete set null,     -- pagamento
  compromisso_id uuid references compromissos on delete set null, -- empréstimo recebido
  descricao text,
  criado_por uuid references auth.users, criado_em timestamptz not null default now()
);
create index on movimentos (household_id, mes);

do $$ declare t text; begin
  foreach t in array array['contas','compromissos','parcelas','movimentos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy membro_%1$s on %1$I for all using (eh_membro(household_id)) with check (eh_membro(household_id))', t);
  end loop;
end $$;

alter publication supabase_realtime add table contas, compromissos, parcelas, movimentos;
