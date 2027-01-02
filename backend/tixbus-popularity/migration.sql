create table public.tixbus_line_consultations (
  day date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  line_code text not null check (line_code ~ '^(AMEP-)?[A-Z0-9]{3}$'),
  daily_token uuid not null,
  primary key(day,daily_token,line_code)
);
alter table public.tixbus_line_consultations enable row level security;
revoke all on public.tixbus_line_consultations from public,anon,authenticated;
grant select,insert,delete on public.tixbus_line_consultations to service_role;
create index tixbus_line_consultations_day_code on public.tixbus_line_consultations(day,line_code);
create function public.tixbus_record_line_consultation(p_code text,p_token uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare d date := (now() at time zone 'America/Sao_Paulo')::date;
begin
 if p_code is null or p_code !~ '^(AMEP-)?[A-Z0-9]{3}$' or p_token is null then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(d::text||p_token::text,0));
 if (select count(*) from public.tixbus_line_consultations where day=d and daily_token=p_token)>=40 then return false; end if;
 insert into public.tixbus_line_consultations(day,line_code,daily_token) values(d,p_code,p_token) on conflict do nothing;
 return found;
end $$;
create function public.tixbus_line_popularity() returns table(line_code text,consultations bigint)
language sql stable security invoker set search_path='' as $$
 select c.line_code,count(*) from public.tixbus_line_consultations c where c.day between (now() at time zone 'America/Sao_Paulo')::date-7 and (now() at time zone 'America/Sao_Paulo')::date-1 group by c.line_code order by count(*) desc,c.line_code
$$;
revoke all on function public.tixbus_record_line_consultation(text,uuid), public.tixbus_line_popularity() from public,anon,authenticated;
grant execute on function public.tixbus_record_line_consultation(text,uuid), public.tixbus_line_popularity() to service_role;
select cron.schedule('tixbus-line-consultations-retention','20 4 * * *', $job$delete from public.tixbus_line_consultations where day < (now() at time zone 'America/Sao_Paulo')::date-7$job$);