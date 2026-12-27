-- The job does not call the Edge Function when no watch (including expired
-- records awaiting cleanup) exists. The server-only token is read from the
-- protected config table and never stored in the repository.
select cron.schedule('tixbus-background-arrivals','* * * * *',$job$
select net.http_post(
 url:='https://svbucxfvijqijynftxjv.supabase.co/functions/v1/tixbus-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-tixbus-cron',(select cron_token from public.tixbus_push_config where id=1)),
 body:='{}'::jsonb,timeout_milliseconds:=45000
) where exists(select 1 from public.tixbus_push_watches)
$job$);
