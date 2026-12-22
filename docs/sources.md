# Sources

What PieBook reads automatically, and why. Licences were read on 22 December 2026. **This is a summary, not legal advice.** Check again before PieBook earns money.

## Official numbers

No key and no AI needed. Each day files up to four new stories, each for a different section, starting with the sections that had the fewest stories in the last two days. All wait for a moderator.

| Provider | Stories | Licence |
|---|---|---|
| [Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice) | Each month: inflation, food prices, unemployment, asylum applications, Ukrainians under protection, excess deaths, electricity by source, tourist nights. Each year: company use of AI, jobs in sport | Free to reuse, also commercially, with credit |
| [European Central Bank](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html) | The euro against the US dollar, each month for ten years | Free to use with credit. Anything sold must say the data is free from the ECB |
| [US Geological Survey](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | The strongest earthquakes of each month | Public domain. Credit requested |
| [Our World in Data](https://ourworldindata.org/faqs) | The newest month's world temperature against every year since 1940, warming, CO₂, democracies, armed conflicts and their deaths, meat | CC BY 4.0, plus each original provider's own licence |
| [Copernicus](https://cds.climate.copernicus.eu/licences/licence-to-use-copernicus-products), through Our World in Data | Monthly temperature | Free for any lawful purpose, with credit |
| [World Bank](https://data.worldbank.org) | World indicators, and comparisons of regions or countries since 2000 | CC BY 4.0 |
| [Cricsheet](https://cricsheet.org/licensing/) | The biggest recent cricket matches, men's and women's, over by over, and the month's top scorers | Open Data Commons Attribution License. The credit is added to each story |
| [International football results](https://github.com/martj42/international_results) | Wins this year, World Cup goals, home advantage, goals per match since 1908 | Public domain (CC0) |
| Wikipedia league tables | Leaders' points, and goals for and against, in five leagues | CC BY-SA 4.0, with credit. A table whose sums don't agree is refused, because anyone can edit it |
| [openfootball](https://github.com/openfootball/football.json) | Earlier seasons, to compare this one with | Public domain (CC0) |

The worker protects against three problems by itself:

- **Closed data:** Our World in Data lists the licence of every original provider. If any isn't clearly open, the story is refused.
- **Retired data:** agencies stop updating datasets without removing them. Monthly numbers older than 4 months and yearly ones older than 3 years are refused.
- **Impossible numbers:** a value over 1,000 times the usual size stops the story. One World Bank series really does jump from 2% to 139,748,925%.
- **Unfinished years:** the current year is left out of Our World in Data's yearly figures.

## Articles for the AI

Used only once an AI model is set up. PieBook makes its own figure and summary and links to the article.

| Source | Text | Terms |
|---|---|---|
| [Global Voices](https://globalvoices.org/about/global-voices-attribution-policy/) | Full | CC BY 3.0. Adapting is allowed, also commercially, with credit |
| The Guardian | Full, with a free key in `GUARDIAN_API_KEY` | The free key is reported to be for non-commercial use. Read the terms when you sign up |
| The Guardian's sport, science, health and politics feeds | A paragraph | For the quieter sections |
| BBC, The Guardian, New York Times, Al Jazeera, Deutsche Welle, NPR, France 24 | Headline and a sentence, by RSS | Each has its own. They also feed "What top outlets are covering" |

## Considered and left out

| Source | Why |
|---|---|
| WHO data | No commercial use, and no changes without permission |
| IMF data | Commercial use needs permission. Automated bulk downloads are banned |
| NASA news | Its rules don't allow naming NASA as the source of AI-made text |
| Jolpica and OpenF1 (Formula 1) | Non-commercial use only |
| TheSportsDB | The free plan is only for developing and testing |
| OpenLigaDB, football-data.org, football-data.co.uk, ClubElo | Their terms could not be confirmed |
| The Conversation | No adapted versions, and no systematic republishing |
| ProPublica | No commercial use, no changes, no automatic republishing |
| Voice of America | Only short blurbs without numbers |
| GDELT | Free and open, but gives links rather than article text, and allows one request every 5 seconds |
| NewsAPI.org | Its free plan is for development only |

Reporters may still cite any of these. The limits above are about reading them automatically.

## Adding one

- **Official data:** add a function to `worker/piebook/official.py` and list it in `STORIES` with its section. Ready-made designs in `stats.py`:
  - `trend_story()`: one measure over time
  - `seasons_story()`: this year's months beside earlier years
  - `same_month_story()`: the newest month against the same month of every year
  - `heat_story()`: every month of every year
  - `parts_story()`: what a total was made of over time
  - `race_story()`: several places over time
  - `ranking_story()`: places compared
- **Trusted source:** add its web address to the `sources` table in a new file in `supabase/migrations`.
- Then run `python -m piebook --dry-run` in `worker` to see the headlines it would make.
