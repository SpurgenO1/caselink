-- Hourly SLA check. Run in the Supabase SQL editor after the app is deployed.
-- Replace <your-app> and <JOB_SECRET> first. The route rejects calls without the right x-job-secret.
select cron.schedule(
  'caselink-sla-check',
  '0 * * * *',
  $$
  select net.http_post(
    url     := 'https://<your-app>.vercel.app/api/v1/jobs/sla-check',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-job-secret', '<JOB_SECRET>'),
    body    := '{}'::jsonb
  );
  $$
);

-- To remove it: select cron.unschedule('caselink-sla-check');
