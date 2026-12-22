# Sources

What PieBook reads automatically, and why. Licences were read on 22 December 2026. **This is a summary, not legal advice.** Check again before PieBook earns money.

## Official numbers

No key and no AI needed. Each run files up to five new stories, taking turns between providers. All wait for a moderator.

| Provider | Stories | Licence |
|---|---|---|
| [Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice) | EU inflation, unemployment and youth unemployment each month; inflation and unemployment in the ten largest EU countries | Free to reuse, also commercially, with credit |
| [European Central Bank](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html) | The euro against the US dollar, each month | Free to use with credit. Anything sold must say the data is free from the ECB |
| [US Geological Survey](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | The strongest earthquakes of each month | Public domain. Credit requested |
| [Our World in Data](https://ourworldindata.org/faqs) | Global temperature, CO₂, largest emitters, meat production | CC BY 4.0, plus each original provider's own licence |
| [World Bank](https://data.worldbank.org) | Twelve yearly world indicators | CC BY 4.0 |

The worker protects against three problems by itself:

- **Closed data:** Our World in Data lists the licence of every original provider. If any isn't clearly open, the story is refused.
- **Retired data:** agencies stop updating datasets without removing them. Monthly numbers older than 4 months and yearly ones older than 3 years are refused.
- **Unfinished years:** the current year is left out of Our World in Data's yearly figures.

## Articles for the AI

Used only once an AI model is set up. PieBook makes its own figure and summary and links to the article.

| Source | Text | Terms |
|---|---|---|
| [Global Voices](https://globalvoices.org/about/global-voices-attribution-policy/) | Full | CC BY 3.0. Adapting is allowed, also commercially, with credit |
| The Guardian | Full, with a free key in `GUARDIAN_API_KEY` | The free key is reported to be for non-commercial use. Read the terms when you sign up |
| BBC, The Guardian, New York Times, Al Jazeera, Deutsche Welle, NPR, France 24 | Headline and a sentence, by RSS | Each has its own. They also feed "What top outlets are covering" |

## Considered and left out

| Source | Why |
|---|---|
| WHO data | No commercial use, and no changes without permission |
| IMF data | Commercial use needs permission. Automated bulk downloads are banned |
| The Conversation | No adapted versions, and no systematic republishing |
| ProPublica | No commercial use, no changes, no automatic republishing |
| Voice of America | Only short blurbs without numbers |
| GDELT | Free and open, but gives links rather than article text, and allows one request every 5 seconds |
| NewsAPI.org | Its free plan is for development only |

Reporters may still cite any of these. The limits above are about reading them automatically.

## Adding one

- **Official data:** add a function to `worker/piebook/official.py` and list it in `PROVIDERS`. `trend_story()` handles a measure over time and `ranking_story()` compares places.
- **Trusted source:** add its web address to the `sources` table in a new file in `supabase/migrations`.
- Then run `python -m piebook --dry-run` in `worker` to see the headlines it would make.
