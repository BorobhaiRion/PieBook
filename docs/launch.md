# Launch guide

1. **Supabase:** create a project. In the SQL editor run the four files in `supabase/migrations`, in number order. Don't run `seed.sql`: it adds made-up stories.
2. **Website:** import the repo in Vercel with `web` as the root directory and add the settings from `web/.env.example`. If you use your own domain, set `NEXT_PUBLIC_SITE_URL` to it. Keep `SUPABASE_SERVICE_ROLE_KEY` secret: it bypasses every rule.
3. **Sign-in emails:** in Supabase → Authentication → URL Configuration, set the Site URL to your site and add `https://your-site/auth/callback` as a redirect URL. Sign-up and password reset both use this. Supabase's built-in email is only for testing, so connect your own email service.
4. **Make yourself admin:** sign up on the site, then run:
   ```sql
   update profiles set role = 'admin', reporter_verified = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```
5. **Worker:** in GitHub → Settings → Secrets and variables → Actions, add the secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, optionally `GUARDIAN_API_KEY` and `AI_API_KEY`, and the variables `WORKER_ENABLED` = `true`, `AI_BASE_URL` and `AI_MODEL`. GitHub pauses schedules in public repos after 60 days without activity.
6. **License:** paste the official text into [`LICENSE`](../LICENSE).
7. **News terms:** read each outlet's RSS and API terms. Several limit commercial use, which matters once PieBook earns money.
8. **App stores:** building and publishing needs an Expo account, plus paid Apple and Google developer accounts. Replace the placeholder icons in `mobile/assets` and settle the app ID `com.piebook.app`, which can't change after release.
9. **Legal pages:** write a privacy policy and terms before you accept real accounts. PieBook stores emails, display names, votes and reporter applications.

## After launch

- **Review queue:** open `/admin` daily. Stories wait there when a check fails or a title looks like a recent one.
- **Corrections:** open the story while signed in as an admin and use "Remove from site". The reporter sees your reason and can send a corrected version.
- **Trusted sources:** the list is the `sources` table. Set `trusted` to `false` to make a source's stories wait for an admin.
- **Worker health:** the `pipeline_runs` table records every run, with errors in `stats`. `ai_usage` records AI tokens.
