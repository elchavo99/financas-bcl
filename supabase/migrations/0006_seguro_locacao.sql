-- v6: seguro da locação. Limite mensal que o Rodrigo cobre quando a locação não rende; o que for usado vira dívida com ele.
alter table public.config add column seguro_limite bigint not null default 0 check (seguro_limite >= 0), add column seguro_desde text check (seguro_desde ~ '^\d{4}-\d{2}$');
alter table public.compromissos add column seguro boolean not null default false;
alter publication supabase_realtime add table public.config;
