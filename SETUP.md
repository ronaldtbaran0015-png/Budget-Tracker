# PennyWise Setup & Deployment Guide

PennyWise includes:
- **`/mobile/`**: React Native + Expo Router + Expo SQLite + Expo SecureStore + Supabase mobile application.
- **`/supabase/`**: PostgreSQL schema migrations, Row Level Security (RLS) policies, Storage bucket policies, and Edge Functions (`scheduled-backup`, `delete-account`).
- **`/src/` & `/server.ts`**: Full-featured interactive web application and Express backup server.

---

## 1. Supabase Project Setup

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. In **SQL Editor** (or via Supabase CLI `supabase db push`), run in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - Optional scheduled backups: `supabase/migrations/0002_scheduled_backup_cron.sql` (replace `<YOUR_PROJECT_REF>` and `<BACKUP_CRON_SECRET>` before running).

This provisions:
- Tables: `profiles`, `categories`, `transactions`, `budgets`, `user_settings`, `backup_logs`
- Strict Row Level Security (`auth.uid() = user_id` / `auth.uid() = id`) on every table
- Private Storage bucket `pennywise-backups` with per-user folder RLS policies
- Onboarding trigger `on_auth_user_created` that creates the user's profile, settings, and default categories automatically

---

## 2. Authentication Providers & URL Configuration (Supabase Auth)

In **Authentication -> URL Configuration**:
- **Site URL**: Your primary production web URL (e.g., `https://ais-pre-tyngrb75c2t7oafp64lasn-156754432074.asia-east1.run.app` or your custom domain — never leave as `http://localhost:3000` in production).
- **Redirect URLs** (add all of these):
  - `https://ais-dev-tyngrb75c2t7oafp64lasn-156754432074.asia-east1.run.app/**`
  - `https://ais-pre-tyngrb75c2t7oafp64lasn-156754432074.asia-east1.run.app/**`
  - `pennywise://auth-callback`
  - `pennywise://reset-password`

In **Authentication -> Providers**:
- **Email**: Enable Email/Password and Confirm Email (email verification).
- **Google OAuth**: Create an OAuth 2.0 Web Client in Google Cloud Console with Authorized Redirect URI `https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback`, then paste the Client ID and Client Secret into Supabase's Google provider settings.
- **Apple OAuth**: Enable Apple provider with your Apple Services ID, Key ID, Team ID, and private `.p8` key, and register `https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback`.

---

## 3. Edge Functions (Scheduled Backups & Account Deletion)

Deploy both Deno Edge Functions using the Supabase CLI:

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy scheduled-backup --no-verify-jwt
supabase functions deploy delete-account
```

Set Edge Function secret (Supabase automatically injects `SUPABASE_SERVICE_ROLE_KEY` inside Edge Functions — never expose it in client `.env` files):

```bash
supabase secrets set BACKUP_CRON_SECRET="your-random-32-char-secret"
```

---

## 4. Environment Variables / Secrets

### Web Preview & Production (AI Studio Secrets Panel or `.env`)
Set these environment variables:
- `VITE_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"`
- `VITE_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"`
- `APP_URL="https://your-live-app-url"` (automatically injected by AI Studio)

### Expo Mobile (`mobile/.env`)
Copy `mobile/.env.example` to `mobile/.env`:
```bash
EXPO_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
EXPO_PUBLIC_SUPABASE_ANON_KEY="YOUR_SUPABASE_ANON_KEY"
EXPO_PUBLIC_APP_SCHEME="pennywise"
```

---

## 5. Running the Mobile App (Expo)

```bash
cd mobile
npm install
npx expo start
```

Use Expo Go or a native development build (`npx expo prebuild` / `eas build`) to test Apple Sign-In, Expo SQLite, Expo SecureStore, and Push Notifications on iOS or Android.

---

## 6. Running the Web App & Server in Production

```bash
npm install
npm run build
NODE_ENV=production npm run start
```
