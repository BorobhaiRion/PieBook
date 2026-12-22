# PieBook

**International news, told in figures.** Every PieBook story is a chart built from a named source and checked before it is published. Verified people and an automated reporter publish; readers vote.

> Status: **built and tested on a local computer, not launched yet.** See the [launch guide](docs/launch.md).

| Read | For |
|---|---|
| [Architecture](docs/architecture.md) | How the parts fit, the publishing rules, security, the database and the public API |
| [Design guide](docs/design.md) | Type, colour, layout and figure rules |
| [Launch guide](docs/launch.md) | Going live, and running the site afterwards |

## What it does

- **Front page** with a lead story, latest news, most upvoted stories and sections. A figure shows what seven major outlets are covering.
- **Nine sections**, a forecasts page, search, RSS and link previews.
- **Story pages** with the figure, its data as a table, the source, and who checked it.
- **AI reporter** that looks for new stories every 66 hours and refreshes headlines every 6 hours.
- **Reporter tools:** live figure preview, a check against the source, and a review queue for admins.
- **Mobile app** for iOS and Android with the same sections, figures and voting.

## Roles

| Role | Can do |
|---|---|
| Guest | Read everything |
| Reader | Vote, apply to become a reporter |
| Reporter (verified) | Submit stories with a source and figure |
| AI reporter | Same as a reporter, automated |
| Admin | Review and remove stories, approve reporters, change roles |

Everyone starts as a reader. The database enforces roles, so calling the API directly can't get around them.

## Run it on your computer

Needs Node 24 or newer, and Python 3.13 or newer for the worker. No Supabase, Docker or keys required.

```powershell
npm install --prefix web
npm install --prefix tools/local-backend
npm run dev --prefix tools/local-backend
```

Open http://localhost:3000. **The first account you create becomes the admin.** Data stays in `tools/local-backend/.data`; delete that folder to start over, and also after pulling a new file in `supabase/migrations`. Password reset links are printed in this window instead of emailed.

To fill the site with real World Bank figures and headlines, keep that running and, in a second PowerShell window:

```powershell
Get-Content tools/local-backend/.data/env | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$k" $v }
cd worker
python -m piebook --force
```

Each run adds three figures, up to twelve. `--dry-run` prints what it would find without saving.

**Mobile app:** in `mobile`, copy `.env.example` to `.env.local`, run `npm install`, then `npx expo start`. A real phone can't reach `localhost`, so point it at the deployed site.

## AI model

AI is **off until you set it up**, and then works with any open-source model served through an OpenAI-compatible API (most model hosts, or your own server):

| Setting | Meaning |
|---|---|
| `AI_BASE_URL` | The host's API address, usually ending in `/v1` |
| `AI_MODEL` | The model's name at that host |
| `AI_API_KEY` | Your key, if the host needs one |
| `AI_MONTHLY_TOKEN_LIMIT` | AI stops for the month after this many tokens. Default 1,000,000 |

Without AI, the worker still publishes World Bank figures and headlines, and reporters' stories go to the admin queue. Pick a model that is good at JSON output.

## Tests

```powershell
npm test --prefix web
npm test --prefix tools/local-backend
npm run smoke --prefix tools/local-backend
cd worker; python -m unittest discover -s tests
```

- `web` and `worker` test the figure maths. Both read `shared/figure-cases.json`, so they can't drift apart.
- `tools/local-backend` runs the real migrations on Postgres and tries to break the rules: self-promotion, publishing without checks, misleading links, voting as someone else.
- `smoke` builds the website for production and opens every public page.

GitHub Actions runs all of these, plus the mobile type check, on every push to `main` and every pull request.

## Roadmap

- [x] **M0–M2** Setup, public feed, accounts, roles, voting
- [x] **M3–M4** Submissions, source checks, review queue, AI reporter
- [x] **M5–M6** Top-news figure, forecasts, mobile app
- [x] **M7** News-site redesign, sections, search, password reset, fairer duplicate checks
- [ ] **Launch** See the [launch guide](docs/launch.md)
- [ ] Ideas: several AI reporters, comments, email digest, dark mode, more languages

## License

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may study, modify and share it for noncommercial use. Commercial use needs the author's written permission.
