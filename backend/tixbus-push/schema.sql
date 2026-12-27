create table public.tixbus_push_config (
 id integer primary key check(id=1),
 cron_token text not null default replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),
 public_key text, private_key text
);
alter table public.tixbus_push_config enable row level security;
revoke all on public.tixbus_push_config from public, anon, authenticated;
grant select,insert,update,delete on public.tixbus_push_config to service_role;
insert into public.tixbus_push_config(id) values(1);
create table public.tixbus_push_watches (
 id text primary key, watch_key text not null, code text not null, line_name text not null,
 stop_id text not null, direction text not null, subscription jsonb not null, routes jsonb not null,
 expires_at timestamptz not null, last_notice jsonb not null default '{}'::jsonb, checked_at timestamptz
);
alter table public.tixbus_push_watches enable row level security;
revoke all on public.tixbus_push_watches from public, anon, authenticated;
grant select,insert,update,delete on public.tixbus_push_watches to service_role;
create index tixbus_push_expires on public.tixbus_push_watches(expires_at);
