# Launch guide

1. **Supabase:** create a project. In the SQL editor run the seven files in `supabase/migrations` in number order, **one at a time**. Don't run `seed.sql`: it adds made-up stories.
2. **Website:** import the repo in Vercel with `web` as the root directory and add the settings from `web/.env.example`. If you use your own domain, set `NEXT_PUBLIC_SITE_URL` to it. Keep `SUPABASE_SERVICE_ROLE_KEY` secret: it bypasses every rule.
3. **Sign-in emails:** in Supabase → Authentication → URL Configuration, set the Site URL to your site and add `https://your-site/auth/callback` as a redirect URL. Sign-up and password reset both use this. Supabase's built-in email is only for testing, so connect your own email service.
4. **Make yourself admin:** sign up on the site, then run:
   ```sql
   update profiles set role = 'admin', reporter_verified = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```
5. **Choose moderators:** they sign up as normal, then you set their role to Moderator at `/admin`. Until you have one, you approve stories yourself.
6. **Worker:** in GitHub → Settings → Secrets and variables → Actions, add the secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, optionally `GUARDIAN_API_KEY` and `AI_API_KEY`, and the variables `WORKER_ENABLED` = `true`, `AI_BASE_URL` and `AI_MODEL`. It runs every hour, which is free for public repos. A private repo would use up to about 750 of its monthly Actions minutes. GitHub pauses schedules in public repos after 60 days without activity.
7. **License:** paste the official text into [`LICENSE`](../LICENSE).
8. **News terms:** read [Sources](sources.md), then each outlet's RSS and API terms. Several limit commercial use, which matters once PieBook earns money.
9. **App stores:** building and publishing needs an Expo account, plus paid Apple and Google developer accounts. Replace the placeholder icons in `mobile/assets` and settle the app ID `com.piebook.app`, which can't change after release.
10. **Legal pages:** write a privacy policy and terms before you accept real accounts. PieBook stores emails, display names, votes and reporter applications.

## After launch

- **Moderation:** open `/moderate` daily. No story goes live without it.
- **Corrections:** open the story while signed in as a moderator. "Take down and ask for changes" sends it back to its writer; "Take down for good" rejects it.
- **Trusted sources:** the list is the `sources` table. Moderators are warned when a source isn't trusted, and its pages are never fetched for the automatic check.
- **Worker health:** the `pipeline_runs` table records every run, with errors in `stats`. `ai_usage` records AI tokens.
