# Saved work: setup, limits, and backups

Students who sign in with Google get their flowcharts and degree plans saved to a Neon Postgres database. Until the steps below are done, sign-in and saving stay hidden and the app works as before.

## Set up

1. **Install Neon.** In Vercel, install Neon from the Marketplace. Choose the **Free** plan and leave **Auth** on. Connect it to the project for **Production** only, and leave **Create database branch for deployment** off: those branches copy students' real notes into test deployments.
2. **Create the tables.** On the database's page in Vercel, click **Open in Neon**, go to **SQL Editor**, paste `db/schema.sql`, and run it. Vercel's own query editor refuses this file.
3. **Create a Google sign-in client.** In Google Cloud, create an OAuth client of type **Web application**. Choose the **External** audience, and once the site is live, fill in **Branding** (home page: the site's address, privacy policy: the same address with `/privacy`) and publish the app. The client's authorized redirect URI is the value of `NEON_AUTH_BASE_URL` followed by `/callback/google`.
4. **Give it to Neon.** In Neon, under **Settings > Auth**, replace the shared Google keys with your client ID and secret (remove the Google provider, then add it again). The shared ones are for development only. Under **Domains**, add the site's address with `https://` and no slash at the end.
5. **Add one secret in Vercel.** Set `NEON_AUTH_COOKIE_SECRET` for Production to a random string of at least 32 characters, e.g. from `openssl rand -base64 32`, or the result of `select gen_random_uuid()::text || gen_random_uuid()::text` in Neon's SQL Editor. Neon sets `DATABASE_URL` and `NEON_AUTH_BASE_URL` itself.
6. **Redeploy.** The app checks these settings when it builds.

If a Vercel Firewall rule limits `/api/`, narrow it to the routes that call Claude: `/api/generate`, `/api/explain`, and `/api/requirements`. Signing in and opening saved work would use up the same allowance.

To test saving outside production, use a second free Neon database with made-up charts.

## Staying on the free plan

The free plan never bills. At its limits, Neon refuses saves or pauses the database until the next month. To stay clear of that:

- In Neon's own console, under **Computes > Edit**, set the size to 0.25 CU for both the minimum and maximum. Vercel's settings page may not offer this.
- Each student can save 100 charts and 20 degree plans, and new saves stop at 900 MB of the 1 GB (`src/lib/limits.ts`).
- Visitors who aren't signed in never reach the database, and saved work is only loaded when its tab is opened.

Don't switch to a paid plan or buy add-ons without David's approval.

## Back up

The free plan has no scheduled backups, so download a copy each week:

1. Once: copy the connection string from Neon (**Connect**) into `.env.local` as `DATABASE_URL=...`, and run `npm install`.
2. Run `npm run backup`. It writes a file to `backups/`, which Git ignores.
3. Move the file somewhere private. It contains students' notes, finished courses, and email addresses.

To put back work that was lost: `npm run backup -- restore backups/<file>`. It adds what is missing and leaves existing ones alone.

## Changing the tables

Take Neon's manual snapshot or run a backup first, then update `db/schema.sql` in the same pull request as the code.
