-- v4: dia do mês em que cada conta fixa (e a poupança) vence. Opcional: nulo = sem data.
alter table public.grupos add column dia smallint check (dia between 1 and 31);
