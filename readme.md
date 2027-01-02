# PieBook

**International news, told in figures.** Every PieBook story is a chart built from a named source, checked, and approved by a moderator. Verified people and an automated reporter write; readers vote.

> Status: **live at [pie-book.vercel.app](https://pie-book.vercel.app)** on free plans. See the [launch guide](docs/launch.md) for running it.

| Read | For |
|---|---|
| [Architecture](docs/architecture.md) | How the parts fit, the publishing rules, security, the database and the public API |
| [Sources](docs/sources.md) | Where the numbers come from, and what each licence allows |
| [Design guide](docs/design.md) | Type, colour, layout and figure rules |
| [Launch guide](docs/launch.md) | Going live, and running the site afterwards |
| [Contributing](CONTRIBUTING.md) | Sending a change. Every one waits for the owner's approval |

## What it does

- **Front page** led by the newest creative story, or else the day's strongest figure, with latest news, most upvoted stories and sections. A figure shows what seven major outlets are covering.
- **Nine sections**, a forecasts page, search, RSS and link previews.
- **Story pages** with the figure, its data as a table, the source, and who checked it.
- **Share cards:** every story figure becomes a picture for Instagram, X and Facebook. Posted links show the figure too.
- **AI reporter** that looks for new stories once a day, from 6 am Bangladesh time, and refreshes headlines every 6 hours.
- **Thirty-one kinds of figure:** line, area, column, bar, stacked, before and after, pie, scatter, heatmap, histogram, timeline, forecast, huge gaps, world map, slope, ranking race, 100 squares, stripes, spotlight, dot crowd, gap, treemap, flow, stream, calendar, rose, ridges, age pyramid, waterfall, people and bubble map. "Best fit" picks one from the shape of the data.
- **Reporter tools:** live figure preview and a check against the source.
- **What everybody is talking about:** the worker compares headlines from some 40 outlets, half of them in Asia, Africa and Latin America, and subjects that more of them cover go first. Two of these a day are set beside their own past, with a figure from open data: a strike on Cuba brings up Cuba's numbers over the years.
- **Headlines from the data:** a story about Bangladesh leads with what its own numbers show, such as a record or a neighbour it passed. Monthly numbers go first, and at most one official story a day may end before last year.
- **A mix of figures:** at least two official stories a day use one of the livelier kinds, and at most three news figures show only two or three numbers, for subjects that several outlets cover.
- **New numbers against their history:** this November beside every November since 1940, or this year's months beside the last three years.
- **Three sport stories a day, from this week's numbers:** always football, then basketball or tennis, then cricket, Formula 1, ice hockey or American football. Last night's best NBA scorers, who improved most on last season, title races week by week, tennis rankings and prize money, the Champions League, every club in Europe's five big leagues, cricket over by over, and Bangladesh's own football year.
- **Three stories a day from around the world:** people on the move, aid, ages and daily life; jobs, prices and software; and the planet with its food. From Malaysia's petrol and Singapore's car permits to food prices in Nigeria, refugees in Chad and inflation in 140 countries.
- **Two hot statistics a day:** what the world suddenly reads about, which countries are in the headlines (on a map), currencies, Spotify and YouTube, Instagram and the most valuable companies.
- **Digs, once a week:** five odd, funny or surprising figures in a section of their own, such as how many cats London's firefighters helped, when New York is loudest, and which languages prefer dogs.
- **Every section gets its turn:** the emptiest ones go first each day.
- **Official numbers** from Eurostat, the European Central Bank, the US Geological Survey, Our World in Data, the World Bank, UNHCR, the US Treasury and others ([full list](docs/sources.md)). They need no key and no AI.
- **Fresh by design:** a story stays in the news for a week after approval. The three most upvoted can stay for up to 9 days.
- **Archive:** ended stories stay readable at the same address, so shared links and search results keep working. Search covers them too. Voting on them is closed.
- **Columns:** writers an admin invites send in one longer piece a week, around a figure with a source or in plain text. A moderator or an admin approves each one, and none is sent to the AI.
- **Profiles:** everyone who publishes has a page at `/by/<name>` with a nickname, a few words and everything they have written. That includes the AI reporter. Readers can follow each of them and see their newest work at `/following`. People who only read have no page, and nobody can see who follows whom.
- **Honest AI:** an admin can name the AI reporter. Its page always says it is software, and shows its model and provider unless an admin hides them.
- **Guess the number:** readers move a slider to answer a question about the news, then see the real number, the figure and what other readers thought. Shared links show the question, never the answer. Moderators write a question in about a minute at `/moderate/guess`.
- **Bangladesh** at `/bangladesh`: every story about the country, including how it compares with its neighbours.
- **Today's post** at `/moderate/post`: the best figure or question of the day with a picture and captions to copy for Facebook and Instagram, in English and as a Bangla draft by the AI, with the link as a separate first comment. PieBook never posts by itself. The Instagram account is set in one place, `web/src/lib/social.ts`.
- **Write for us** at `/write-for-us`: what reporters and column writers do, and how to apply. A small invitation opens once for new visitors to the front page, then stays behind the pen at the top.
- **AI check for reporters:** every figure a person submits is read by the AI, which leaves a note for the moderator. A person always decides.
- **New Year greeting:** a graph that draws "2027" opens over the front page from 1 to 3 January 2027, Bangladesh time, until a reader closes it. It goes by itself. For another holiday, change the dates in `web/src/lib/new-year.ts` and the picture in `NewYear.tsx`.
- **Visitor counts** at `/admin/readers`: readers a month, how many came back, daily totals and where visits come from. No cookies, nothing about any person. Moderators' and admins' own devices are left out.
- **Light pages:** figures are drawn once on the server and kept by the hosting network. The chart library loads only when a reader points at or taps a story's figure.
- **Motion:** figures uncover as you scroll and grow from their card into the story. All of it stops for readers who ask their device for less motion.
- **Moderation:** nothing goes live until a moderator approves it. They can send a story back with feedback; the AI or the reporter fixes and resubmits it.
- **Creative stories:** a moderator asks a question, the AI researches it, and the figure waits for approval with a source for every number. It can rank things, set two measures against each other for 160 countries, such as air pollution and life expectancy, or follow countries over the years. At most two in any five days, and only while the free AI allowance has room. A moderator who asks for more needs an admin's permission.
- **One workspace:** profile, moderation and admin tools share a menu that shows each person only their own parts, with counts of what waits for them. Steps that are hard to undo ask first.
- **Activity log:** every decision and change of access is recorded by the database, with who made it. Moderators see the ones about stories and columns.
- **Mobile app** for iOS and Android with the same sections, figures and voting. Swipe for the next story. Columns are only on the website for now.
- **Installable:** phones can add the website to the home screen.

## Roles

| Role | Can do |
|---|---|
| Guest | Read everything |
| Reader | Vote, follow writers, apply to become a reporter |
| Reporter (verified) | Submit stories with a source and figure |
| AI reporter | Same as a reporter, automated |
| Moderator | Approve, send back, reject and take down stories. Can't write stories or manage people |
| Admin | Everything a moderator can, plus submit stories, approve reporters, change roles, invite column writers and see visitor counts |

Writing columns is an invitation, not a role: anyone above can have it as well.

Everyone starts as a reader. The database enforces roles, so calling the API directly can't get around them.

## Run it on your computer

Needs Node 24 or newer, and Python 3.13 or newer for the worker. No Supabase, Docker or keys required.

```powershell
npm install --prefix web
npm install --prefix tools/local-backend
npm run dev --prefix tools/local-backend
```

Open http://localhost:3000. **The first account you create becomes the admin.** Data stays in `tools/local-backend/.data`; delete that folder to start over. New files in `supabase/migrations` are applied when you restart. Password reset links are printed in this window instead of emailed.

To fill the site with real official figures and headlines, keep that running and, in a second PowerShell window:

```powershell
Get-Content tools/local-backend/.data/env | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$k" $v }
cd worker
python -m piebook --force
```

Each run sends up to ten official figures to **Moderate**, where you approve them. It takes about a minute. `--dry-run` prints what it would find without saving.

**Mobile app:** in `mobile`, copy `.env.example` to `.env.local`, run `npm install`, then `npx expo start`. A real phone can't reach `localhost`, so point it at the deployed site.

## AI model

AI is **off until you set it up**, and then works with any open-source model served through an OpenAI-compatible API (most model hosts, or your own server):

| Setting | Meaning |
|---|---|
| `AI_BASE_URL` | The host's API address, usually ending in `/v1` |
| `AI_MODEL` | The model's name at that host |
| `AI_API_KEY` | Your key, if the host needs one |
| `AI_SEARCH_MODEL` | Optional. The model that searches the web for creative stories when Wikipedia and open data don't have the answer. On Groq it is `openai/gpt-oss-20b` unless you choose another. Other hosts need one with a `browser_search` tool |
| `AI_BACKUP_BASE_URL`, `AI_BACKUP_MODEL`, `AI_BACKUP_API_KEY` | Optional. A second host, asked only when the first is out of its free share or not answering |
| `AI_MONTHLY_TOKEN_LIMIT` | AI stops for the month after this many tokens. Default 1,000,000 |

### Recommended free start

[Groq](https://console.groq.com/keys) with OpenAI's open-weight `gpt-oss-120b`. Checked on 22 December 2026:

```
AI_BASE_URL=https://api.groq.com/openai/v1
AI_MODEL=openai/gpt-oss-120b
AI_API_KEY=your key
AI_MONTHLY_TOKEN_LIMIT=3000000
```

- **On your computer:** put these lines in `web/.env.local`, which Git ignores, and restart the site. For the worker, load both files first:

  ```powershell
  Get-Content tools/local-backend/.data/env, web/.env.local | Where-Object { $_ -match '^\w+=' } | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$k" $v }
  ```
- **Live:** add them in Vercel, and in GitHub as described in the [launch guide](docs/launch.md).
- **Free limits:** [Groq lists](https://console.groq.com/docs/rate-limits) 10 requests and 8,000 tokens a minute, and 100 requests and 200,000 tokens a day. PieBook needs up to about 140,000 tokens a day. It waits when the host says to slow down, so a full run takes 20 to 40 minutes.
- **Upgrading** is a change of settings. The same model costs $0.33 per million tokens in and $0.71 out, or about $1 a month at PieBook's current pace.
- **Backup:** Cloudflare Workers AI offers the same model, free for [10,000 "neurons" a day](https://developers.cloudflare.com/workers-ai/platform/pricing/), roughly 40 stories. On the Workers **Free** plan it stops when that is used up and never bills. Searching the web for creative stories still needs Groq. Tested with a stand-in, not yet with a real Cloudflare account:

  ```
  AI_BACKUP_BASE_URL=https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID/ai/v1
  AI_BACKUP_MODEL=@cf/openai/gpt-oss-120b
  AI_BACKUP_API_KEY=a token that may only use Workers AI
  ```

Without AI, the worker still sends official figures to the moderators and refreshes headlines. It can't write news stories or fix the ones moderators send back. Pick a model that is good at JSON output.

## Tests

```powershell
npm test --prefix web
npm test --prefix tools/local-backend
npm run smoke --prefix tools/local-backend
cd worker; python -m unittest discover -s tests
```

- `web` and `worker` test the figure maths. Both read `shared/figure-cases.json`, so they can't drift apart.
- `tools/local-backend` runs the real migrations on Postgres and tries to break the rules: self-promotion, publishing without a moderator, misleading links, voting as someone else.
- `smoke` builds the website for production and opens every public page.

GitHub Actions runs all of these, plus the mobile type check, on every push to `main` and every pull request.

## Roadmap

- [x] **M0–M2** Setup, public feed, accounts, roles, voting
- [x] **M3–M4** Submissions, source checks, review queue, AI reporter
- [x] **M5–M6** Top-news figure, forecasts, mobile app
- [x] **M7** News-site redesign, sections, search, password reset, fairer duplicate checks
- [x] **M8** Moderators, feedback, and resubmission by the AI and by reporters
- [x] **M9** More official data sources, Global Voices articles
- [x] **M10** Share cards
- [x] **M11** Daily news cycle, more kinds of figure, creative stories
- [x] **M12** Fresh figures compared with their history, balanced sections
- [x] **M13** Archive, columns, visitor counts, lighter pages, motion, backup AI
- [x] **M14** Profiles and following for reporters, column writers and the AI
- [x] **M15** Design pass: fuller front page, cards that line up and open anywhere, clearer figures, easier navigation
- [x] **M16** Nine more open data sources: commodity prices, US debt, the taka, food prices in Bangladesh, conflict deaths, refugees, AI models, developers, US polls
- [x] **M17** Code review fixes: safe sign-in links, private reader list, checked names at sign-up, fresh pictures for corrected columns
- [x] **M18** Creative stories answered from free sources, with whole tables read by code; clearer figures with printed values and the headline's row picked out
- [x] **M19** A reason to come back: the day in numbers, a daily "Which is higher?" game, a lead chosen by its figure, thin days filled from the archive, an email when stories wait, and stricter rules for AI figures
- [x] **M20** Weather: twenty cities on one scale, and seven days for each, from MET Norway
- [x] **M21** Stories stay a week, every section always shows something, and people with an account can choose their city for the weather
- [x] **M22** Workspace, step 1: shared menu, profile split into overview, work, public page and settings, clearer buttons that ask before big steps
- [x] **M23** Workspace, step 2: reviewing one story at a time, ready-made feedback, a checklist, keyboard shortcuts and the review pie
- [x] **M24** Workspace, step 3: admin overview, applications, people with search, and the AI reporter's health. Columns became a feed of posts
- [x] **M25** Workspace, step 4: history for moderators, an activity log for admins, and each writer's approval rate and score
- [x] **M26** The road to 100 readers a month: Guess the number, a Bangladesh page and data, ready-made posts, WhatsApp sharing, readers counted by month, and stories refused when their words contradict their numbers
- [x] **M27** Livelier football, Instagram, and creative stories that compare: two measures against each other, or several over the years, with code doing the maths
- [x] **M28** Moderators' questions stay inside the free AI allowance; anything over it waits for an admin's permission
- [x] **M29** Columns in plain text, an AI check on every reporter's figure, and an invitation to write
- [x] **M30** Livelier daily stories: creative first, trending subjects, past-year comparisons, 31 more news feeds, new data sources and eight new kinds of figure
- [x] **M31** Fresh sport and hot statistics every day: NBA, NHL, NFL, Formula 1, tennis, Champions League, news map, readers, music, followers, companies and currencies
- [x] **M32** The whole world: ten more kinds of figure, 34 more news feeds from Asia, Africa, Latin America and on software, nature and rights, and daily stories on refugees, aid, jobs, prices, food, ages, warming, software and space
- [x] **M33** Upkeep: charts split into parts can no longer pass for a total, last year's numbers come first, a private weekly backup (`python tools/backup.py`), a stricter browser policy, and a shorter front page on phones that shows its figure at once
- [x] **M34** Digs: a weekly section of odd and surprising numbers from nine open sources, and eight more news feeds about science and curiosities
- [ ] Next: weekly email (needs a domain), columns in the app
- [ ] Before earning money: Vercel Pro, and new terms for the Guardian and the news feeds
- [ ] Ideas: several AI reporters, comments, dark mode, more languages

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may study, modify and share it for noncommercial use. Commercial use needs the author's written permission.
