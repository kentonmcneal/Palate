-- Monthly admission ceiling, in addition to the existing daily ceiling.
-- No allowance is activated. An operator must reconcile opening usage, approve
-- the month's cap, and set both daily and monthly policy before admission.
-- Gross first-tier list-cost reservations intentionally ignore free credits.
-- Calendar month here is UTC admission time, NOT Google's invoice timezone.
begin;
alter table public.google_spend_policy
  add column monthly_cap_micros bigint not null default 0
    check (monthly_cap_micros between 0 and 9007199254740991),
  add column opening_month date,
  add column opening_monthly_micros bigint
    check (opening_monthly_micros between 0 and 9007199254740991),
  add column allow_atmosphere boolean not null default false;
create table public.google_monthly_reservations (
  month date primary key check (extract(day from month) = 1),
  spend_micros bigint not null default 0 check (spend_micros between 0 and 9007199254740991)
);
alter table public.google_monthly_reservations enable row level security;
revoke all on table public.google_monthly_reservations from public, anon, authenticated, service_role;
comment on table public.google_monthly_reservations is
  'Permanent conservative gross-cost reservations, not invoices. Failures are not refunded. Opening usage lives in operator-owned google_spend_policy.';

create or replace function public.bump_google_spend(
  p_day date, p_micros integer, p_cap_micros bigint
)
returns table (
  new_spend_micros bigint, new_count integer,
  crossed_warn boolean, crossed_trip boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  policy public.google_spend_policy%rowtype;
  admission_day date;
  admission_month date;
  reserved bigint;
begin
  -- Every admission and policy edit takes this same lock. Recompute time after
  -- waiting; caller-selected dates cannot create a fresh daily/monthly budget.
  select * into policy from public.google_spend_policy where singleton for update;
  if not found or policy.daily_cap_micros = 0 or policy.monthly_cap_micros = 0
     or p_cap_micros is distinct from policy.daily_cap_micros then
    raise exception 'Google spend policy disabled or caller cap mismatch' using errcode = '42501';
  end if;
  admission_day := (clock_timestamp() at time zone 'UTC')::date;
  admission_month := date_trunc('month', admission_day)::date;
  if p_day is distinct from admission_day or p_micros is null
     or p_micros not in (0, 20000, 25000, 35000) then
    raise exception 'Invalid Google reservation date or reviewed price' using errcode = '22023';
  end if;
  if policy.opening_month is distinct from admission_month or policy.opening_monthly_micros is null then
    raise exception 'Google monthly opening usage not reconciled' using errcode = '42501';
  end if;
  if p_micros = 25000 and not policy.allow_atmosphere then
    raise exception 'Google review and atmosphere purchases disabled' using errcode = '42501';
  end if;
  select m.spend_micros into reserved from public.google_monthly_reservations m where m.month = admission_month;
  reserved := coalesce(reserved, 0);
  -- Subtraction avoids overflow near bigint limits. Counts are never reset on
  -- policy changes; lowering the cap takes effect on the next admission.
  if policy.opening_monthly_micros > policy.monthly_cap_micros
     or reserved > policy.monthly_cap_micros - policy.opening_monthly_micros
     or p_micros > policy.monthly_cap_micros - policy.opening_monthly_micros - reserved then
    raise exception 'Google monthly reservation ceiling reached' using errcode = '42501';
  end if;
  insert into public.google_monthly_reservations(month, spend_micros)
    values(admission_month, p_micros)
    on conflict(month) do update set spend_micros = public.google_monthly_reservations.spend_micros + excluded.spend_micros;
  -- The existing caller must still reject a daily over-cap total. Such attempts
  -- conservatively consume monthly capacity; no uncertain attempt is refunded.
  return query select * from public.reserve_google_spend_internal(admission_day, p_micros, policy.daily_cap_micros);
end;
$$;
revoke all on function public.bump_google_spend(date, integer, bigint) from public, anon, authenticated;
grant execute on function public.bump_google_spend(date, integer, bigint) to service_role;
commit;
