-- v3: dia em que cada renda cai e data de vencimento de cada parcela (opcionais: nulo = sem data).
alter table public.rendas add column dia smallint check (dia between 1 and 31);
alter table public.parcelas add column vence date;
alter table public.parcelas add constraint parcelas_vence_no_mes check (vence is null or mes = extract(year from vence)::int::text || '-' || lpad(extract(month from vence)::int::text, 2, '0'));
