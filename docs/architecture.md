# Architecture

## The parts

```
 7 outlets' RSS, Global Voices, Guardian API, 14 official data services
              │
     worker/ (Python, GitHub Actions, every hour)     ──► open-source AI model (optional)
              │ service key                                      ▲
              ▼                                                  │
     Supabase: Postgres + sign-in  ◄──────────  web/ (Next.js, Vercel)
              ▲                                   │  pages, /api, /embed
              │ sign-in and votes                 ▼
              └───────────────  mobile/ (Expo: iOS, Android)
```

| Folder | Job |
|---|---|
| `web/src/app/(site)` | Pages: front, latest, topic, forecasts, search, story, archive, columns, profiles (`by`), following, about, login, submit, write |
| `web/src/app/(site)/(desk)` | The pages behind the sign-in, with one shared menu: account (overview, work, public, settings), moderate, admin (overview, applications, people, AI reporter, visitors, activity log). The folder name is not part of the address. The menu only hides links; each page and the database check who is asking |
| `web/src/app/api`, `embed` | Public JSON and single figures, used by the mobile app |
| `web/src/app/figure`, `card` | Figures drawn as pictures: for pages, and to share |
| `web/src/lib` | Logic: `front.ts` layout, `figure.ts` data to figure, `verify.ts` source check, `stories.ts` and `columns.ts` reading, `draw.ts` figures as pictures |
| `worker/piebook` | `feeds` headlines, `official`, `opendata`, `worldbank` and `stats` official data, `analyze` AI steps, including fixing sent-back stories, `creative` answers to moderators' questions, `pipeline` order of work |
| `supabase/migrations` | Tables, security rules and the functions that publish. **The rules live here** |
| `mobile/src` | The app's screens. Figures are the website's `/embed` pages, so they always match |
| `shared` | Example figures that both `figure.ts` and `figure.py` must reproduce |
| `tools/local-backend` | Real Postgres (PGlite) behind a small Supabase stand-in, for development and tests |

## How a story gets published

**Nothing goes live until a moderator approves it**, whoever wrote it.

```
 write ──► automatic check ──► waiting for a moderator ──► published
                ▲                    │            │
                │              send back with     └──► rejected
                │                feedback
                └── writer or AI fixes it
```

1. **Submit.** `submit_story()` (people) or `submit_ai_story()` (worker) saves it as `pending_review`. No one can insert a story directly.
2. **Same link?** Refused. Tracking codes, `www.` and trailing slashes are ignored when comparing.
3. **Automatic check**, to help the moderator. It never publishes by itself.
   - Every number in the figure, headline and summary must appear in the source text. Headline and summary numbers may also come from the figure.
   - The AI model, if there is one, compares the story with the source. Every figure a person submits goes to it, also when the page can't be read: then it gets the passage the reporter pasted, or only judges whether the story agrees with itself. The check passes only when the numbers and the AI agree against the page itself (`verdict.ts`).
   - A similar title from the last 14 days is pointed out. It may be a different story: "UK inflation rises to 3.2%" and "US inflation rises to 3.2%" look alike.
   - Official figures skip all three, because the numbers come straight from the publisher.
4. **Moderator.** At `/moderate` they see the story, figure, source text and check result. They see one at a time, the oldest first, and can skip. They approve it, reject it, or send it back. The last two need feedback, and common reasons are ready to pick (`ReviewForm.tsx`).
5. **Fix and resubmit.** The new version goes through step 3 again and returns to the moderators, next to the old version and the feedback.

### Who fixes it

- **Reporters** see the feedback in their account and edit the story at `/submit/<id>`. They can change anything, including the source.
- **PieBook AI** fixes its stories on the worker's next hourly run. It gets the feedback, the story and the source text, and may only use numbers that are in the source or were already filed. If the feedback can't be met, or three tries fail, the story returns to the moderators with the reason. Running out of tokens doesn't use up a try.

### Rules the database enforces

- Only moderators and admins decide, and moderators can't decide on their own stories.
- A decision counts only for the version the moderator was looking at.
- Only a story's writer can resubmit it, and only after it was sent back.
- A live story can be taken down for good, or taken down for changes.
- The AI doesn't bring back a link that was rejected. A person may.
- Every decision is kept in `reviews` with a copy of that version.

`checked_by` records how the numbers were checked (`official-data`, `ai`, or `editor` when only the moderator did), and the story page shows it.

## Archive

A story leaves the lists after its time is up (`0015_week_long_stories.sql`), but its address keeps working. Ordinary reads still show live stories only. `published_story()`, `archived_stories()` and `search_all_stories()` in `0011_archive_columns_readers.sql` are the only way to ended ones, and they return just what readers may see. Stories that were taken down are not in the archive. Votes on ended stories are refused by the database.

## Columns

Longer pieces by writers an admin invites at `/admin/people`. They follow the same path as stories: `submit_column()`, a moderator at `/moderate/columns`, feedback, resubmission. The differences:

- **One a week for each writer**, enforced by the database.
- **They don't end** after a week.
- **Plain text only.** `##` makes a subheading and a hyphen a list. HTML and links appear as typed, so a column can't hide where a link goes.
- **With a figure or in plain text** (`0019_text_columns.sql`). The database takes a whole figure with its source, or none. A plain one gets a share card with its words.
- **No AI.** The automatic check only looks for the figure's numbers in the source, which costs nothing.
- Stopping a writer keeps the columns they have published.

## Profiles and following

`profiles.handle` and `profiles.bio` hold a writer's page address and text (`0012_profiles.sql`). Only people who publish get an address: approved reporters, invited column writers and the AI. A page opens to readers for reporters, active column writers, the AI, and anyone with something published, so an admin or moderator who has never published stays private. The same rule decides whose name and role the database gives out at all (`0014_review_fixes.sql`): readers can only look up themselves.

- **Changing it:** `save_my_page()` for writers, `save_ai_page()` for the AI, admins only.
- **Names can't mislead.** The database refuses another writer's nickname, and any with "PieBook" in it unless an admin sets it. This also guards direct changes to `profiles`.
- **The AI's model and provider** come from the worker, which calls `report_ai_model()` once a run for each model it used. So the page names what really ran, including the backup. Hidden parts are left out by the database, not just by the page.
- **Follows are private.** Only totals are public. Following doesn't send anything; `/following` shows the newest work.

**What it costs**, measured with the live stories: a profile reads 2 to 18 KB from the database, the front page 23 KB. With 6,000 stories and 41,000 follows, the new reads took 1 to 23 milliseconds on a laptop, and a follow takes 172 bytes. Pages show 12 stories at a time. Name links and the section menu are not preloaded, which saves about a third of the front page's requests.

## Visitor counts

The reader's browser calls `count_view()` in the database directly, so counting uses none of Vercel's allowance. It sends the page's address and one word for where the visit came from. The database keeps one total per day, page and source. It ignores pages that don't exist, which keeps the table small. Anyone can call it, so treat the numbers as an estimate.

**Readers a month** (`0017_guesses_and_readers.sql`, `reader_months`): the reader's own browser remembers that it was counted this month and calls `count_reader()` once, and once more when it returns on another day. The database only adds one to a total. A person with two devices counts twice. A device that has opened `/moderate` or `/admin` is never counted again, for pages either.

Links that PieBook hands out end in `?from=share`, because WhatsApp and most apps don't say where a visit came from. Those visits count as social, and so do visits with Facebook's own `fbclid` mark.

## Guess the number

A moderator picks a live story, one number from its figure, a question and a slider (`/moderate/guess`). `save_guess()` checks that the figure really shows the number and that the day is free. The newest question stays on for up to a week.

- **The answer stays in the database.** `guess_question()` gives a reader the question and slider only. `make_guess()` counts the guess and then returns the answer with the story. `current_guess()` also names the story, so that the front page can leave it out: its headline has the answer. That number is never sent to the reader's browser, though someone who calls the API directly can find it.
- **Only totals are kept:** one row for each place on the slider, in `guess_counts`. They stay hidden until there are 20 guesses. The page shows the middle guess, which a few wild or false guesses can't move much. Nothing stops one person from guessing many times, so the page says that it is not a scientific poll.
- **Never a game:** war, deaths, disease and disasters, by the same rule as "Which is higher?" (`fairGame()` in `quiz.ts`).
- The browser calls the database directly, so guessing uses none of the website's own allowance.

## Creative stories

A moderator or admin books a question at `/moderate/prompts`. The database allows **at most 2 in any 5 days, and 1 a day** (`creative_limit()` in `0010_creative.sql`). Failed and cancelled prompts don't count. Moderators can change their own waiting prompts; admins can change any, and swap two days.

On its day, `worker/piebook/creative.py` answers it after the daily news is done:

1. **Plan.** The main model decides the measure, what it means for each item, whether it is a ranking, and where to look.
2. **Free sources first.** Questions about countries go to Our World in Data's search, which gives exact numbers without any AI; closed licences are refused. Everything else starts at Wikipedia. One good table often answers the whole question.
3. **Read.** The worker opens the pages itself. For a table, the AI only says which columns hold the names and the values, and code reads every row. For sentences, the AI picks facts with their exact words. Reading uses the search model's own allowance, and the main model when that is used up.
4. **Prove.** A fact counts only if its words are on that page, with the number in them and about the same thing. Footnote marks and dates don't count as numbers.
5. **Search the web last.** Only for items still missing. Groq's search can't be relied on: some searches make it answer "Internal Server Error" every time, and one used 106,000 tokens, half a day's allowance. So its answers are capped, and when it fails the research goes on with Wikipedia.
6. **Build.** The main model chooses the facts and writes the words. Code copies the values, so they can't be mistyped or swapped. It refuses a ranking that skips anyone above its last row, and any number that isn't in the facts. The AI then gets one more try, with the reason.
7. **Check, then moderate.** Moderators see each number with its sentence and link. They can't approve their own prompts; admins can.

### Staying inside the free allowance

`0018_ask_permission.sql` keeps moderators inside the AI host's free limit. The numbers stand in one place, `ai_allowance()`: 200,000 free tokens a day for one model, of which PieBook plans with 160,000, and up to 20,000 for one question.

- `creative_over_limit()` says why a question could be too much: too many tokens on that day, or more than 2 in 5 days. For today it counts the last 24 hours, for later days an average day of the last week, always of the busiest model.
- **A moderator's** question over the limit gets the status `asking`. It shows up on the admin's overview, menu and email. Only `decide_creative()` lets it through, and only an admin may call that. At most three can wait per moderator.
- **An admin's** own question over the limit has to be confirmed first.
- Permission is for that question. A moderator can cancel it, but no longer change it.
- When a day turns out busier than expected, a booked question waits, unless an admin allowed it.
- Moderators' Bangla drafts stop as well when the day's share is nearly used up.

The AI host itself refuses anything over its limit, so none of this can cost money. If you change the AI plan, change `ai_allowance()` in a new migration.

### Questions that compare

`worker/piebook/compare.py` answers questions about countries that need more than one ranking. A short first request sorts the question; anything else goes the way above.

| Kind | Example | Figure |
|---|---|---|
| `against` | Life expectancy of the top 3 countries against their air quality | One dot per country, those in the question in orange. For "the best 3 and the worst 3", the best are blue |
| `together` | Income, life expectancy and births per woman in Bangladesh since 1990 | One line per measure, all starting at 100 when their units differ |
| `years` | Internet use in Bangladesh, India and Pakistan since 2000 | One line per country |

- **Data:** the World Bank's 1,500 development indicators (CC BY 4.0) and Our World in Data's charts, there only when every original licence is open. Its best-known life expectancy, happiness and obesity charts are not. The AI picks from a short list and never sees or types the numbers.
- **Code does the maths:** who ranks where, who overtook whom and since when, and how closely two measures go together (Spearman's rank correlation, which a few extreme countries can't bend). The AI gets these findings and only writes the words.
- **Never a cause:** two things that go together don't show that one causes the other. Words that say so are refused, and every such story ends with that sentence.
- **Refused text** gets up to two more tries with the reason, then plain sentences made by code. If the final check objects, the text is written once more.
- **Countries under a million people** are left out, unless the question names them, because tiny states fill the top of most rankings. A number may be up to 4 years older than the others, and the findings say so.
- An air quality index isn't published by country, so yearly fine dust (PM2.5) stands in for it.
- When a moderator sends one back, the AI can only change its words. For another figure, ask again.

It takes 3,500 to 9,000 tokens and 10 to 40 seconds.

### What it costs, and what was left out

A question now takes about 5,000 to 10,000 tokens and under a minute of work, plus waiting when a free service asks for it. **Guess lists are the main danger:** asked for the five deadliest animals, the AI first looked up five it thought of and missed the real fifth. That is why rankings come from whole tables.

Considered and left out: Wikidata, UN SDG, DBnomics and Data Commons (wrong, old or missing numbers, or a key needed); Exa and Linkup (their terms bar publishing what they find); Brave and Mojeek (need a payment card). Tavily is the first choice if web search is ever needed more: 1,000 searches a month, no card, and it stops at the limit. Ask them first whether a public site counts as "internal business purposes".

If it fails, it tries once more the next day and then says why. An outage of the AI service doesn't count as a try: the worker asks again about every 6 hours, for up to two days. Only `https` pages on the open internet are read, and every redirect is checked again. Creative work has its own token count, so it can't use up the news budget.

**To loosen the limit,** replace `creative_limit()` in a new migration. **To let reporters ask,** change the `is_staff()` checks in `request_creative()`, `creative_calendar()` and `creative_prompt_list()`.

## How long stories stay

- A story is live for **a week from approval**. Approving it again after changes starts a new week. (It was 24 hours until December 2026, which left most sections empty.)
- The **three most upvoted** of the last 9 days (with a score above zero) stay as long as they hold their place, for at most 9 days. If one drops out, the next best takes its place.
- Votes only count on live stories, so an ended one can't be voted back.
- An ended story is **hidden, not deleted**. Its record stays, so the AI doesn't report the same link again, and staff can still look it up.
- The database's own access rule does this (`0015_week_long_stories.sql`), so the website, app, search, RSS and API all follow it to the minute, with no scheduled job. Shared card pictures can stay cached for a day longer.

To change the times, edit `top_story_ids()`, `is_live()` and the "live stories readable" policy in a new migration, together with `archived_stories()`, and `recent_topics()` in the worker, which fills the emptiest sections of the same week first. **What it costs:** the front page reads about 45 stories, some 20 KB compressed, so the free 5 GB a month covers around 250,000 front page visits. New stories are collected once a day, on the first run after `STORY_HOUR` in `worker/piebook/pipeline.py`: midnight UTC, 6 am in Bangladesh. GitHub often starts the hourly worker only every 5 or 6 hours.

## Thin days

With fewer than 9 live stories, the front page and Latest add up to six that ended this month, marked as earlier (`fillUp()` in `front.ts`). With none at all, the newest ended ones take the whole page. They are read from the archive at most once a minute, and voting on them stays closed.

## Telling the owner that stories wait

After each run, `worker/piebook/notify.py` looks at the queue. The first waiting story opens one GitHub issue assigned to the repository's owner, new ones add a comment, and an empty queue closes it. GitHub sends the emails. It uses the token every GitHub run gets for free, which may only read the code and write issues. The issue holds a count and a link, never the stories.

## What the AI's figures must pass

Besides the checks on sources, code refuses a news figure when the headline's number isn't in it, or when it doesn't say what it measures ("Count"). When the source only gives a limit, such as "over 73%", the moderator gets a warning, because a chart draws it as exactly 73. These rules cost no AI tokens.

Words must agree with numbers too. `wrong_way()` in `analyze.py` refuses "fell to $91.01, down from $83.10". The AI's own check once passed exactly that. It only speaks up when both numbers stand in the same sentence, so moderators still need to read.

## Weather

`web/src/lib/weather.ts` reads twenty cities from MET Norway and keeps one summary for an hour in the host's shared cache (`use cache: remote`). A plain `use cache` would live in one server's memory, and each new server would ask again. When MET Norway is down, the block hides and the next try comes ten minutes later. `forecast.ts` does the sums: the next 24 hours, so that every city is compared over the same hours, and up to seven days by each city's own clock. To change the cities, edit `CITIES` there. Everyone sees the same general weather. People with an account can choose a city when they sign up, on their account page or on `/weather`. It is kept in Supabase's own sign-in record (`user_metadata.city`), which other readers can't see, so it needed no new table. People can write there themselves, so it is checked against `CITIES` each time. Nobody's location is looked up.

## Digs

Odd, funny and surprising numbers, once a week. `run_digs()` in `pipeline.py` files five of the stories in `digs.py` on the first run from Thursday midnight UTC, under the topic `Digs`. They come from open data only, so they need no AI, and wait for a moderator like everything else. Reporters can't choose the section. A story's address holds the period of its numbers, so the database refuses the same numbers twice and the next one in line takes the place. Until `0020_digs.sql` has run, the worker files none.

On the front page they keep to their own section, after Creative. `arrangeFront()` leaves them out of the lead, the cards and Latest, because five arrive together and would fill the news.

## The front page

`arrangeFront()` in `web/src/lib/front.ts`:

- **Lead:** a story of the last two days with 3 votes or more, the best-voted first. Otherwise the richest figure of the newest half day (`richness()`).
- **Beside it:** the two newest from other sections, preferring figures with more than two values.
- **Latest:** the next three. **Most upvoted this week:** up to five, chosen before the cards and shown when there are three. The lead is left out but keeps its place in the ranking. **More news:** the next five.
- **By section:** every topic with a story left shows its newest figure and up to three headlines, in the menu's order. One figure each keeps the page light.

On phones the lead's figure comes before its words, and only the first five sections show, with one headline each. The menu leads to the rest. The credit at the end of a summary ("Data: …") is shown apart, on the story's own page (`summary.ts`).

No story repeats in these lists. The number strip above them (`NumberStrip.tsx`) points to stories further down. The game (`quiz.ts`) is built on the server from live and recently ended figures, the same for everyone on a day (UTC). A reader's score and streak stay in their own browser.

## Forecasts

A straight line fitted to the past, with a 95% prediction band. It needs 6 or more evenly spaced years or months and reaches at most a third as far ahead as the history, never more than 6 steps. Values can't go below zero if the past never did, and shares of a whole stop at 100%. The worker only forecasts yearly official data when the trend is strong (R² of at least 0.9 over 12 or more years).

## Data

| Table | Holds |
|---|---|
| `profiles` | Display name, page address, bio, role, whether a reporter is verified |
| `stories` | Title, summary, topic, link, status, version, score, `checked_by` |
| `figures` | Vega-Lite chart description and its data |
| `sources` | Outlets by web address, and whether each is trusted |
| `verifications` | Every automatic check, with reasons |
| `creative_prompts` | Questions for the AI, their day and how they went |
| `story_sources` | The page and sentence behind each number of a creative story |
| `reviews` | Every moderator decision, the feedback, and the version it was about |
| `votes` | One per reader and story. Private; only the total is public |
| `columnists`, `columns` | Invited writers and their columns. Reached only through functions |
| `follows` | Who follows whom. Private |
| `ai_page`, `ai_models` | What the AI's page shows, and what it has run on |
| `page_views` | Visitor totals per day, page and source |
| `reader_months` | Readers, and readers who came back, per month |
| `guesses`, `guess_counts` | Questions with their answers, and how many readers chose each place on the slider |
| `reporter_applications` | Requests to become a reporter |
| `headlines` | Seven days of outlet headlines |
| `pipeline_runs`, `ai_usage` | Worker history and AI tokens. Server only |

A story's status is `pending_review`, `changes_requested`, `published` or `rejected`.

Topics are listed in three places that must match: `0020_digs.sql` (which enforces them), `web/src/lib/topics.ts` and `worker/piebook/analyze.py`.

## Security

- **Table access** is spelled out in `0008_table_access.sql`: each role gets only the actions it needs. A new table is private until a migration grants access.
- **Row-level security** is on for every table. Roles, publishing and scores change only through database functions that check who is asking.
- **Feedback is private** to the writer and the moderators.
- **Decisions are recorded** in `activity` (`0016_activity.sql`): reviews, roles, invitations, applications and changes to the AI's page. Database triggers write it, so no way of making a decision skips it, and the API can't change it. `activity_list()` shows moderators decisions on stories and columns, and admins everything. Names are looked up, not copied, so they disappear when someone leaves.
- **The service key** bypasses those rules. Only the website's server and the worker have it.
- **Public pages read as a signed-out visitor**, so shared responses can't contain anyone's votes.
- **Fetching sources:** only `https` pages on trusted hosts, and every redirect is checked again, so a link can't reach internal systems.
- **Misleading links** such as `https://evil.example\@un.org` are refused.
- **Figures** can't load outside data, run expressions or add links.
- **AI prompts** treat articles as untrusted text, and the number check does not depend on the AI.
- **Costs:** a monthly AI token cap, and 30 submissions a day per reporter.
- **Browser policy** (`next.config.ts`): pages load scripts, styles and pictures only from PieBook, and talk only to PieBook and its database. The chart library runs without `eval`.
- **Framing:** other sites can show `/embed` figures but no other page.

## Speed

- Figures are drawn once on the server as small SVG pictures (`/figure/<id>/<size>.svg`), and the hosting network keeps each for a day. In a test with the live stories they were 8 to 41 KB each; the chart library is about 290 KB and now loads only when a reader explores a story's figure. Addresses change when a story is published again.
- A taken-down story's figure can stay reachable at its picture address for up to a day, like its share card.
- Headlines are cached for a minute, and `/api` responses for a minute on the hosting network.
- AI requests stay small enough for free plans: articles are cut to 12,000 characters, and long source pages to the parts around the figure's numbers. When the host says to slow down, the worker waits.
- Pages read stories live, so new and removed stories show at once. If traffic outgrows the free database tier, cache `listStories()` first.

## Share cards

`/card/<id>/post.png` (1080 × 1350, for Instagram) and `/card/<id>/wide.png` (1200 × 630, for link previews) show a published story's figure with its headline, source and date.

- `web/src/lib/card.tsx` draws them on the server with the same chart theme as the pages (`chart-theme.ts`). Fonts are in `web/assets/fonts` (SIL Open Font License).
- Story pages name the wide card as their preview picture, so X, Facebook and messaging apps show the figure when someone posts the link.
- The website's share pop-up and the app's Share button use the same pictures. On phones they open the system's share sheet, which is the only way a website can hand a picture to Instagram.
- The hosting network keeps a card for a day, so a removed story's card can stay reachable that long.

## Public API

Read-only JSON, open to any site.

| Address | Returns |
|---|---|
| `/api/feed?topic=economy&page=2` | 20 stories a page. `topic` is a section's address name or `forecasts` |
| `/api/stories/12` | One story with its figure |
| `/api/headlines` | Topic counts and each outlet's latest headline |
| `/card/12/post.png`, `/card/12/wide.png` | A figure as a picture to share |
| `/embed/12` | One figure as a page, for an iframe |
| `/figure/12/card-0.svg` | One figure as a drawing, in the sizes the site uses |
| `/card/c3/post.png`, `/figure/c3/card-0.svg` | The same for a column |
| `/feed.xml` | RSS with the 30 newest stories |

## Known limits

- Search covers English titles and summaries.
- Headline topics are matched by keyword, so some are wrong and many fall in "Other".
- RSS items carry only a sentence or two, so most news figures come from Global Voices or, with a free key, the Guardian. Both give full articles.
- The number check finds a number anywhere in the source. It can't tell what the number refers to; that is the AI's and the moderator's job.
- No emails are sent about reviews. Writers see feedback in their account, and moderators see new stories at `/moderate`.
