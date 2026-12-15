-- ============================================================================
-- Optional: Scheduled Automatic Backup Cron Job (requires pg_cron + pg_net)
-- Run in Supabase SQL Editor after deploying the `scheduled-backup` Edge Function
-- Replace <PROJECT_REF> and <BACKUP_CRON_SECRET> in Supabase Vault.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Example daily schedule at 02:00 UTC calling the scheduled-backup Edge Function:
-- SELECT cron.schedule(
--   'pennywise-daily-cloud-backup',
--   '0 2 * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduled-backup',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<BACKUP_CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
