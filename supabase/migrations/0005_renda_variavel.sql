-- v5: renda variável. Fixa: vale `rendas.valor` todo mês. Variável: vale só o que estiver em rendas_mes; mês sem registro = 0.
alter table public.rendas add column variavel boolean not null default false;
create table public.rendas_mes (
  renda_id uuid not null references public.rendas on delete cascade,
  mes text not null check (mes ~ '^\d{4}-\d{2}$'),
  valor bigint not null check (valor >= 0),
  primary key (renda_id, mes)
);
alter table public.rendas_mes enable row level security;
create policy membro_rendas_mes on public.rendas_mes for all to authenticated
  using (exists (select 1 from public.rendas r where r.id = renda_id and public.eh_membro(r.household_id)))
  with check (exists (select 1 from public.rendas r where r.id = renda_id and public.eh_membro(r.household_id)));
grant select, insert, update, delete on public.rendas_mes to authenticated;
alter publication supabase_realtime add table public.rendas_mes;
