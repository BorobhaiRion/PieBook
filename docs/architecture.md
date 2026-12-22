# Architecture

## The parts

```
 7 outlets' RSS, Guardian API, World Bank API
              │
     worker/ (Python, GitHub Actions, every 6 hours) ──► open-source AI model (optional)
              │ service key                                      ▲
              ▼                                                  │
     Supabase: Postgres + sign-in  ◄──────────  web/ (Next.js, Vercel)
              ▲                                   │  pages, /api, /embed
              │ sign-in and votes                 ▼
              └───────────────  mobile/ (Expo: iOS, Android)
```

| Folder | Job |
|---|---|
| `web/src/app/(site)` | Pages: front, latest, topic, forecasts, search, story, about, login, account, submit, admin |
| `web/src/app/api`, `embed` | Public JSON and single figures, used by the mobile app |
| `web/src/lib` | Logic: `front.ts` layout, `figure.ts` data to figure, `verify.ts` source check, `stories.ts` reading |
| `worker/piebook` | `feeds` headlines, `worldbank` official data, `analyze` AI steps, `pipeline` order of work |
| `supabase/migrations` | Tables, security rules and the functions that publish. **The rules live here** |
| `mobile/src` | The app's screens. Figures are the website's `/embed` pages, so they always match |
| `shared` | Example figures that both `figure.ts` and `figure.py` must reproduce |
| `tools/local-backend` | Real Postgres (PGlite) behind a small Supabase stand-in, for development and tests |

## How a story gets published

1. **Submit.** `submit_story()` (people) or `submit_ai_story()` (worker) saves it as `pending_review`. No one can insert a story directly.
2. **Same link?** Refused. Tracking codes, `www.` and trailing slashes are ignored when comparing.
3. **Numbers.** Every number in the figure, headline and summary must appear in the source text. Headline and summary numbers may also come from the figure.
4. **AI check.** The model compares the story with the source. No model means no automatic pass.
5. **Decision.** `record_verification()` publishes only when all of these hold. Otherwise an admin decides.
   - The check passed.
   - The source is on the trusted list.
   - No story published in the last 14 days has a similar title.

World Bank data skips steps 3 and 4, and the title comparison, because the numbers come straight from the publisher and its headlines repeat by design.

A similar title sends a story to an admin rather than refusing it: "UK inflation rises to 3.2%" and "US inflation rises to 3.2%" look alike but are different news.

`checked_by` records who approved a story (`official-data`, `ai` or `editor`) and the story page shows it.

## The front page

`arrangeFront()` in `web/src/lib/front.ts`:

- **Lead:** the highest score among stories within two days of the newest. Without votes, the newest.
- **Latest and More news:** the next nine by date.
- **Sections:** any topic with three or more remaining stories. Thinner topics share a last row.

No story repeats, except in "Most upvoted this month", which ranks the last 30 days by score.

## Forecasts

A straight line fitted to the past, with a 95% prediction band. It needs 6 or more evenly spaced years or months and reaches at most a third as far ahead as the history, never more than 6 steps. Values can't go below zero if the past never did, and shares of a whole stop at 100%. The worker only forecasts World Bank data when the trend is strong (R² of at least 0.9 over 12 or more years).

## Data

| Table | Holds |
|---|---|
| `profiles` | Display name, role, whether a reporter is verified |
| `stories` | Title, summary, topic, link, status, score, `checked_by` |
| `figures` | Vega-Lite chart description and its data |
| `sources` | Outlets by web address, and whether each is trusted |
| `verifications` | Every check and admin decision, with reasons |
| `votes` | One per reader and story. Private; only the total is public |
| `reporter_applications` | Requests to become a reporter |
| `headlines` | Seven days of outlet headlines |
| `pipeline_runs`, `ai_usage` | Worker history and AI tokens. Server only |

Topics are listed in three places that must match: `0004_news_site.sql` (which enforces them), `web/src/lib/topics.ts` and `worker/piebook/analyze.py`.

## Security

- **Row-level security** is on for every table. Roles, publishing and scores change only through database functions that check who is asking.
- **The service key** bypasses those rules. Only the website's server and the worker have it.
- **Public pages read as a signed-out visitor**, so shared responses can't contain anyone's votes.
- **Fetching sources:** only `https` pages on trusted hosts, and every redirect is checked again, so a link can't reach internal systems.
- **Misleading links** such as `https://evil.example\@un.org` are refused.
- **Figures** can't load outside data, run expressions or add links.
- **AI prompts** treat articles as untrusted text, and the number check does not depend on the AI.
- **Costs:** a monthly AI token cap, and 30 submissions a day per reporter.
- **Framing:** other sites can show `/embed` figures but no other page.

## Speed

- Figures are drawn when they are about to scroll into view.
- Headlines are cached for a minute, and `/api` responses for a minute on the hosting network.
- Pages read stories live, so new and removed stories show at once. If traffic outgrows the free database tier, cache `listStories()` first.

## Public API

Read-only JSON, open to any site.

| Address | Returns |
|---|---|
| `/api/feed?topic=economy&page=2` | 20 stories a page. `topic` is a section's address name or `forecasts` |
| `/api/stories/12` | One story with its figure |
| `/api/headlines` | Topic counts and each outlet's latest headline |
| `/embed/12` | One figure as a page, for an iframe |
| `/feed.xml` | RSS with the 30 newest stories |

## Known limits

- Search covers English titles and summaries.
- Headline topics are matched by keyword, so some are wrong and many fall in "Other".
- RSS items carry only a sentence or two, so most news figures need the free Guardian API key, which gives full articles.
- The number check finds a number anywhere in the source. It can't tell what the number refers to; that is the AI's or the editor's job.
