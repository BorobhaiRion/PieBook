# Launch guide

## The free stack

Limits read on 22 December 2026.

| Part | Service | Free limit | What PieBook needs |
|---|---|---|---|
| Database and sign-in | [Supabase](https://supabase.com/pricing) | 500 MB, 5 GB of data out a month, 50,000 active users a month | About 9 KB a story, so roughly 50,000 stories |
| Website | [Vercel Hobby](https://vercel.com/docs/plans/hobby) | 100 GB of transfer and 1 million requests a month. [Personal or non-commercial use only](https://vercel.com/legal/terms) | About 20 KB a page, plus scripts and fonts |
| Worker | [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) | $12 of computing a month for private repos, about 2,000 minutes | About 1,200 minutes |
| AI | [Groq](https://console.groq.com/docs/rate-limits) | 200,000 tokens a day | Up to 140,000 a day, usually about 50,000 |
| Emails | [Resend](https://resend.com/pricing) | 100 a day, 3,000 a month | One for each sign-up or password reset |

**Why Supabase:** PieBook's sign-in, roles and publishing rules are built on it. [Neon](https://neon.com/pricing) has a larger free database (1 GB) and never pauses, but moving would mean rebuilding sign-in and the API layer. Its data limit is the same 5 GB.

### Weak spots of the free plan

- **Data out.** The front page reads about 110 KB from the database per visit before compression, so 5 GB is roughly 45,000 front-page visits a month. Caching pages for a few minutes removes most of this.
- **No backups.** Supabase includes them only from Pro. Make your own copy every week with `python tools/backup.py` (see [Backups](#backups)).
- **Pausing.** Free projects pause after a week without activity. The hourly worker keeps PieBook active, so keep it switched on.
- **Emails.** Supabase's own sender allows 2 an hour, so connect Resend before inviting anyone.

### When to pay

| When | Change | Cost |
|---|---|---|
| Ads, subscriptions or other income | Vercel Pro | $20 a month per developer |
| Supabase usage above 80% of a limit, or accounts you can't afford to lose | Supabase Pro: 8 GB, 250 GB out, daily backups | From $25 a month |
| More than 100 emails a day | Resend Pro | $20 a month |
| Groq's daily limit is reached often | Groq's paid plan | About $1 a month at today's pace |

## Steps

1. **Supabase:** create a project. Create the tables in the SQL editor, in two parts. Each command copies one part; paste it into a new query and press Run before copying the next.
   ```powershell
   Get-ChildItem supabase/migrations/000[1-5]*.sql | Get-Content -Raw -Encoding UTF8 | Set-Clipboard
   ```
   ```powershell
   Get-ChildItem supabase/migrations/*.sql | Where-Object Name -ge '0006' | Get-Content -Raw -Encoding UTF8 | Set-Clipboard
   ```
   They must be separate, because the second part uses names that Postgres only accepts once the first is saved. Don't run `seed.sql`: it adds made-up stories.
   Then put the project's address and keys in `web/.env.live` (Git ignores it) and check that it works and is locked down:
   ```powershell
   npm run check-live --prefix tools/local-backend
   ```
2. **Website:** import the repo in Vercel with `web` as the root directory and add the settings from `web/.env.example`. If you use your own domain, set `NEXT_PUBLIC_SITE_URL` to it. Keep `SUPABASE_SERVICE_ROLE_KEY` secret: it bypasses every rule.
   After the first deploy, paste a story link into a private post on X or Facebook and check that the figure appears.
   Then in Vercel → Settings → Functions, set the function region to the one nearest the database, and redeploy. Tokyo is `hnd1` in Vercel and `ap-northeast-1` in Supabase. Far apart, every page takes a second or more longer.
3. **Sign-in emails:** in Supabase → Authentication → URL Configuration, set the Site URL to your site and add `https://your-site/**` as a redirect URL. Keep the two stars: password reset links carry extra text after `/auth/callback`. Sign-up and password reset both use this. Supabase's built-in email is only for testing, so connect your own email service.
4. **Make yourself admin:** sign up on the site, then run:
   ```sql
   update profiles set role = 'admin', reporter_verified = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```
5. **Choose moderators:** they sign up as normal, then you find them at `/admin/people` and set their role to Moderator. Until you have one, you approve stories yourself.
6. **Worker:** in GitHub → Settings → Secrets and variables → Actions, add the secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, optionally `GUARDIAN_API_KEY` and `AI_API_KEY`, and the variables `WORKER_ENABLED` = `true`, `AI_BASE_URL` and `AI_MODEL`. For a backup AI host, add the secret `AI_BACKUP_API_KEY` and the variables `AI_BACKUP_BASE_URL` and `AI_BACKUP_MODEL`, here and in Vercel. It runs every hour, which is free for public repos. A private repo includes about 2,000 minutes a month; the worker uses about 1,200 of them. GitHub pauses schedules in public repos after 60 days without activity.
7. **News terms:** read [Sources](sources.md), then each outlet's RSS and API terms. Several limit commercial use, which matters once PieBook earns money.
8. **App stores:** building and publishing needs an Expo account, plus paid Apple and Google developer accounts. Replace the placeholder icons in `mobile/assets` and settle the app ID `com.piebook.app`, which can't change after release.
9. **Legal pages:** write a privacy policy and terms before you accept real accounts. PieBook stores emails, display names, votes and reporter applications.

## Working with a developer

They work in a fork and never get write access, so they can't merge anything. [CONTRIBUTING.md](../CONTRIBUTING.md) is their guide.

1. They open a pull request to `test`. GitHub runs all the tests.
2. The owner reads it and merges it into `test`. Vercel builds a test address for that branch.
3. The owner tries it there, then merges `test` into `main`, which goes live.

- **Rules:** a ruleset on `test` and `main` lets only the repository's admin update them. GitHub's free plan has rulesets for public repositories only.
- **Merge with "Create a merge commit"**, never squash or rebase. Vercel's free plan refuses commits whose author isn't the owner of the Vercel account.
- **Keep the live keys out of test:** in Vercel, every setting with a key belongs to Production only. Without a database the test address shows the built-in sample stories. For testing sign-in and moderation there, give Preview the keys of a second Supabase project, never the live one.
- Never share the logins of GitHub, Vercel, Supabase or Groq, or the secret keys.

## Updating

When a push brings a new file in `supabase/migrations`, run it once in Supabase → SQL Editor. Copy just that file, for example:

```powershell
Get-Content supabase/migrations/0019_text_columns.sql -Raw -Encoding UTF8 | Set-Clipboard
```

`0011` to `0019` can each be run before or after the push that brings them. Until one has run, its parts stay empty and everything else works. Run them in order.

## Backups

```powershell
python tools/backup.py
```

It reads every table and saves one zip file in `PieBook backups` in your user folder, outside this public project, and keeps the newest twelve. It needs `web/.env.live`. The zip has people's email addresses in it, so don't share it. To run it by itself every Sunday at 20:00, from the project folder:

```powershell
schtasks /Create /TN "PieBook backup" /SC WEEKLY /D SUN /ST 20:00 /TR "pythonw \`"$PWD\tools\backup.py\`""
```

**Putting one back** into an empty project: run the migrations, add the accounts, then load each table's file with `jsonb_populate_recordset` while `session_replication_role` is `replica`, and set every `id` sequence past its highest number. Passwords are not in the backup, so people reset theirs. Tested on 1 January 2027 against the practice database.

## Finding readers

The goal is 100 readers a month, first of all in Bangladesh. Telling people matters more than new features.

1. **Before you start:** make an Instagram account whose profile link is the front page with `?from=share`. Ask three writers for one column each: "The number about Bangladesh that surprised me", about 400 words and one figure. Send them `/write-for-us`.
2. **Every day, 15 minutes:** write a question at `/moderate/guess`, then post it from `/moderate/post`. Share the post to your Story with a link sticker, because links in captions can't be tapped. Answer comments. Words for Facebook and WhatsApp are on the same page; on Facebook the link goes in the first comment.
3. **Each writer** shares their own column with their own friends.
4. **Every week:** look at `/admin/readers` and do more of what brought people.

| Day after launch | If | Then |
|---|---|---|
| 14 | Fewer than 25 readers | Change the posts and groups, not the website |
| 30 | 100 readers | Invite three more writers |
| 30 | People come but don't guess | Try other kinds of question |
| 30 | People guess but don't return | Consider a weekly email, which needs a domain |

**Google:** add the site in [Search Console](https://search.google.com/search-console) as a "URL prefix", choose "HTML tag" and press Verify, then send in `sitemap.xml`. The code for pie-book.vercel.app is in `web/src/app/layout.tsx`; another address needs its own, as `GOOGLE_SITE_VERIFICATION` in Vercel. Google News needs no application, but asks sites to say who runs them and how to reach them: set `PUBLISHER_NAME` and `CONTACT_EMAIL` in Vercel, with an address you don't mind making public.

## After launch

- **Moderation:** open `/moderate` daily. No story goes live without it. Columns have their own page in the same menu.
- **Column writers:** they sign up as normal, then you find them at `/admin/people` and press Invite. Start with a few people you trust.
- **Each day:** `/admin` lists what needs you, and says when the AI reporter has a problem.
- **Who did what:** `/admin/log`. Moderators see story and column decisions at `/moderate/history`.
- **Visitors:** `/admin/readers`.
- **The AI's page:** name it, and choose what it shows, at `/admin/ai`. Its latest runs and monthly allowance are there too.
- **Corrections:** open the story while signed in as a moderator. "Take down and ask for changes" sends it back to its writer; "Take down for good" rejects it.
- **Trusted sources:** the list is the `sources` table. Moderators are warned when a source isn't trusted, and its pages are never fetched for the automatic check.
- **Worker health:** the `pipeline_runs` table records every run, with errors in `stats`. `ai_usage` records AI tokens.
