-- Run once in the Supabase SQL editor (Database -> Extensions also works).
-- pg_trgm is also created by the first migration; pg_cron and pg_net are Supabase only.
create extension if not exists pg_trgm;
create extension if not exists pg_cron;
create extension if not exists pg_net;
