-- Nightly checks: ArrivePing work orders and visits, and QuickBooks bills against subcontract purchase orders.
-- 08:17 UTC is 02:17 in Winnipeg (03:17 in summer). Reads only; the route sends nothing to either system.
DO $$ BEGIN
  PERFORM cron.unschedule('bmd-nightly');
EXCEPTION WHEN others THEN NULL; END $$;
--> statement-breakpoint
SELECT cron.schedule('bmd-nightly', '17 8 * * *', $$
  SELECT net.http_post(
    url := 'https://project--4ee30e5b-d222-45f5-8a77-2a181efc21f2.lovable.app/api/public/sync/nightly',
    headers := jsonb_build_object('Content-Type','application/json','x-intake-token',(SELECT token FROM public.intake_cron WHERE id = 1)),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
