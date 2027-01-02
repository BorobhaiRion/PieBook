# Sources

What PieBook reads automatically, and why. Licences were read on 22 December 2026. **This is a summary, not legal advice.** Check again before PieBook earns money.

## Official numbers

No key and no AI needed. Each day files three sport stories, two hot statistics, three stories from around the world (see below) and up to two more, each for a different section, starting with the sections that had the fewest stories in the last week. At least two use a livelier figure than bars or a single line. All wait for a moderator.

| Provider | Stories | Licence |
|---|---|---|
| [Eurostat](https://ec.europa.eu/eurostat/help/copyright-notice) | Each month: inflation, food prices, unemployment, asylum applications, Ukrainians under protection, excess deaths, electricity by source, tourist nights. Each year: company use of AI, jobs in sport | Free to reuse, also commercially, with credit |
| [European Central Bank](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html) | The euro against the US dollar, each month for ten years | Free to use with credit. Anything sold must say the data is free from the ECB |
| [US Geological Survey](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | The strongest earthquakes of each month | Public domain. Credit requested |
| [Our World in Data](https://ourworldindata.org/faqs) | The newest month's world temperature against every year since 1940, warming, CO₂, democracies, armed conflicts and their deaths, meat | CC BY 4.0, plus each original provider's own licence |
| [Copernicus](https://cds.climate.copernicus.eu/licences/licence-to-use-copernicus-products), through Our World in Data | Monthly temperature | Free for any lawful purpose, with credit |
| [World Bank](https://data.worldbank.org) | For creative questions, any of its 1,500 development indicators. World indicators, comparisons of regions or countries since 2000, and Bangladesh beside India, Pakistan, Nepal and Sri Lanka | CC BY 4.0 |
| [Cricsheet](https://cricsheet.org/licensing/) | The biggest recent cricket matches, men's and women's, over by over, and the month's top scorers | Open Data Commons Attribution License. The credit is added to each story |
| [International football results](https://github.com/martj42/international_results) | Bangladesh's wins year by year, most wins this year, World Cup goals, home advantage, goals per match since 1908 | Public domain (CC0) |
| Wikipedia league pages | Top scorers, title races, leaders' points, and goals for and against, in five leagues | CC BY-SA 4.0, with credit. A table whose sums don't agree, or a scorer with more goals than their club, is refused, because anyone can edit it |
| [openfootball](https://github.com/openfootball/football.json) | Earlier seasons, to compare this one with | Public domain (CC0) |
| [World Bank commodity prices](https://www.worldbank.org/en/research/commodity-markets) | Oil, rice, gold and coffee, each month for ten years | CC BY 4.0 |
| [US Treasury](https://fiscaldata.treasury.gov/api-documentation/) | US national debt, each month | Free, also commercially |
| [Frankfurter](https://frankfurter.dev/) | Bangladeshi taka per US dollar, each month | Blended rates may be used commercially. Never call it the official rate |
| [World Food Programme](https://data.humdata.org/dataset/wfp-food-prices-for-bangladesh) | Food prices in Bangladesh against a year earlier, in the same markets | CC BY-IGO |
| [Uppsala Conflict Data Program](https://ucdp.uu.se/downloads/) | Deaths in organised violence by country last month | CC BY 4.0. Monthly numbers are provisional |
| [UNHCR](https://www.unhcr.org/terms-use-datasets) | Where refugees come from, and refugees from Myanmar in Bangladesh, twice a year | CC BY 4.0, credited as "UNHCR Refugee Population Statistics Database" |
| [Epoch AI](https://epoch.ai/data/ai-models) | Notable AI models by country this year | CC BY 4.0 |
| [GitHub Innovation Graph](https://github.com/github/innovationgraph) | Software developers by country, each quarter | Public domain (CC0) |
| [VoteHub](https://votehub.com/polls/api/) | US presidential approval, each month | CC BY 4.0 |
| [NASA/JPL](https://ssd-api.jpl.nasa.gov/doc/cad.html) | Known asteroids passing closer than the Moon, each month | US government data. Ask one question at a time |
| [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html) | Known planets around other stars, by how they were found | Free to use with the credit each story carries |

Added on 28 December 2026: the last two, maps and dot crowds of all countries from the World Bank, and coffee, cocoa and fish from Our World in Data. Electric cars, solar power, happiness and smoking were tried there and left out, because their original providers' licences aren't open.

The nine before NASA were added on 23 December 2026, after a live test of each. Two need another look before PieBook earns money: UNHCR's terms were read only as search extracts, and the World Food Programme's own website is stricter than the licence on its dataset.

### Sport and hot statistics

Added on 1 January 2027, after a live test of each. `sport_today()` and `hot_today()` in `official.py` decide whose turn it is.

| Provider | Stories | Licence |
|---|---|---|
| [SportsDataverse](https://github.com/sportsdataverse/sportsdataverse-data) | NBA: best of the night, stars, biggest leap on last season, title race. NHL: the goal race | CC BY 4.0 |
| [nflverse](https://github.com/nflverse/nflverse-data) | NFL passers | CC BY 4.0 |
| [F1DB](https://github.com/f1db/f1db) | The Formula 1 title race | CC BY 4.0 |
| Wikipedia tables | Tennis rankings and prize money, Champions League scorers, Spotify, Instagram, YouTube, the most valuable companies | CC BY-SA 4.0, with credit. A table that is out of order or out of date is refused |
| [Wikimedia page views](https://doc.wikimedia.org/generated-data-platform/aqs/analytics-api/documentation/access-policy.html) | What the world suddenly reads about | Public domain (CC0) |
| Frankfurter | Which currencies moved most in a month | Blended rates may be used commercially |
| PieBook's own count | Which countries are in the headlines | Ours |

### Around the world

Added on 1 January 2027, in `globe.py`. `world_today()` in `official.py` decides whose turn it is.

| Provider | Stories | Licence |
|---|---|---|
| UNHCR | Refugees: from where to where, hosts, Asia, year by year | CC BY 4.0 |
| [OCHA Financial Tracking Service](https://data.humdata.org/dataset/global-requirements-and-funding-data) | What the UN's appeals asked for and got | CC BY-IGO |
| [International Labour Organization](https://www.ilo.org/rights-and-permissions) | Inflation in about 140 countries, young people without work | CC BY 4.0 |
| World Food Programme | Food prices in 16 countries. A change above 150% is refused as unlikely | CC BY-IGO |
| World Bank | Men and women by age, where the world grew | CC BY 4.0 |
| [Copernicus Climate Pulse](https://pulse.climate.copernicus.eu/) | Yesterday's temperature of the world and its seas against the same date since 1940 | Copernicus licence: any lawful use, with credit |
| Our World in Data | Rice and wheat harvests, seasons in seven countries | CC BY 4.0, original licences checked each time |
| [data.gov.my](https://developer.data.gov.my/faq) | Fuel prices and blood donations in Malaysia | CC BY 4.0 |
| [data.gov.sg](https://data.gov.sg/open-data-licence) | The price of a car permit in Singapore | Any use, with credit |
| [DATA.GOV.HK](https://data.gov.hk/en/terms-and-conditions) | Trips out of Hong Kong, day by day | Any use, with credit |
| [CISA](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) | Software holes that attackers used | Public domain (CC0) |
| GitHub Innovation Graph | Programming languages | Public domain (CC0) |
| [GCAT](https://planet4589.org/space/gcat/) | Rocket launches | CC BY |

- **SportsDataverse and nflverse collect from the leagues' own sites.** They label the files CC BY 4.0, but read the leagues' terms before PieBook earns money.
- **Files on GitHub** are read through its interface for programs, because its `robots.txt` keeps programs away from the download links. The daily run uses its own `GITHUB_TOKEN`. Without one, GitHub allows 60 questions an hour.
- **Wikipedia's most-read list** includes pornographic titles and robots' clicks. Only subjects that two or more outlets have in a headline are used, and only readers' own visits are counted.

### Digs

Added on 3 January 2027, in `digs.py`. Once a week, from Thursday midnight UTC, five of these wait for a moderator in their own section. `this_week()` decides whose turn it is. A story returns only when there are new numbers.

| Provider | Stories | Licence |
|---|---|---|
| [NYC Open Data](https://www.nyc.gov/opendata/get-started/FAQs) | New York's loudest hour, rats by month, ice cream trucks, forbidden pets | "There are no restrictions on the use of Open Data" |
| [London Fire Brigade](https://data.london.gov.uk/dataset/animal-rescue-incidents-attended-by-lfb) | Animals rescued | Open Government Licence v3, with credit |
| [The Economist](https://github.com/TheEconomist/big-mac-data) | The Big Mac index, twice a year | CC BY 4.0 |
| [City of Seattle](https://data.seattle.gov/City-Administration/Seattle-Pet-Licenses/jguv-t9rb) | Names of dogs and cats | Marked as public domain |
| [The Nobel Prize](https://www.nobelprize.org/about/terms-of-use-for-api-nobelprize-org-and-data-nobelprize-org/) | How old winners are | CC0 |
| [openFDA](https://open.fda.gov/license/) | Why food is called back in the US | CC0 |
| Wikimedia page views | Hangovers by weekday, cats against dogs in 13 languages | CC0 |
| [NASA/JPL](https://cneos.jpl.nasa.gov/fireballs/) | Space rocks that blew up in the sky | US government data |
| US Geological Survey | One week's earthquakes, tiny ones included. Left out in a week with one of magnitude 6.5 or more | Public domain |

- **Names change inside a dataset.** New York renamed its ice cream truck complaints during 2026. Counting one name would have invented a peak in August.
- **One burst can decide a year.** The Hindi page about dogs normally gets under 2,000 visits a month, and got 48,000 in December 2026. So pages are compared by their middle month.
- **Wikimedia** allows a program without contact details about ten questions a minute, so these two stories take a few minutes. That is fine once a week.

The worker protects against these problems by itself:

- **Closed data:** Our World in Data lists the licence of every original provider. If any isn't clearly open, the story is refused.
- **Retired data:** agencies stop updating datasets without removing them. Monthly numbers older than 4 months and yearly ones older than 3 years are refused.
- **Parts that pass for a total:** a chart can split its measure, such as deaths by kind of conflict. Without one clear total the chart is refused (`official.main_column()`). In December 2026 a first column was read as the total, and a death rate of 258 was published as 1.54.
- **Impossible numbers:** a value over 1,000 times the usual size stops the story. One World Bank series really does jump from 2% to 139,748,925%.
- **Unfinished years:** the current year is left out of Our World in Data's yearly figures.

## Articles for the AI

Used only once an AI model is set up. PieBook makes its own figure and summary and links to the article.

| Source | Text | Terms |
|---|---|---|
| [Global Voices](https://globalvoices.org/about/global-voices-attribution-policy/) | Full | CC BY 3.0. Adapting is allowed, also commercially, with credit |
| The Guardian | Full, with a free key in `GUARDIAN_API_KEY` | The free key is reported to be for non-commercial use. Read the terms when you sign up |
| Section feeds of the BBC, The Guardian, New York Times, NPR, Deutsche Welle and France 24 | A sentence or a paragraph | For the quieter sections. Each has its own terms |
| CBS News, The Hindu, The Daily Star, Prothom Alo English, The Business Standard | A sentence to a whole article | Each has its own terms. The last three are from Bangladesh |
| Dawn, The Express Tribune, Malay Mail, Rappler, The Korea Herald, The Korea Times, Yonhap, Japan Today, South China Morning Post, The Straits Times, VnExpress, Antara, Bangkok Post, The Times of India, EconomyNext, The Times of Central Asia, The Diplomat | A sentence to a whole article | Each has its own terms, and its robots.txt allows reading the feed |
| Premium Times, AllAfrica, Agência Brasil, MercoPress, Buenos Aires Times, TechCrunch, Rest of World, Mongabay, Inside Climate News, Human Rights Watch | A sentence to a whole article | The same |
| Live Science, Space.com, Popular Science, Ars Technica, Big Think, Atlas Obscura, The Markup, 360info | A paragraph to a whole article | The same. Added on 3 January 2027 for curious subjects |
| [Our World in Data's Data Insights](https://ourworldindata.org/data-insights) | Full | CC BY 4.0 |
| BBC, The Guardian, New York Times, Al Jazeera, Deutsche Welle, NPR, France 24 | Headline and a sentence, by RSS | Each has its own. They also feed "What top outlets are covering" |

### Trending news and its past

`feeds.mark_trending()` counts how many outlets have a headline about the same thing. The most covered subjects go first. For two of them a day, `history.py` asks the AI which open dataset would put the news in perspective, and code draws the past years. All numbers in such a figure come from one dataset, never from the article, and the story names both.

Datasets by country that already have last year's numbers are offered first (`newest.py`): inflation and unemployment from the International Labour Organization, and refugees by origin and by host country from UNHCR, all CC BY 4.0. Stories whose numbers end before last year share **one place a day**, and official ones get it only when nothing newer was found (`OLD_PER_RUN`).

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
| UN News, Channel NewsAsia, US EIA news | `robots.txt` keeps programs away from their feeds |
| SciDev.Net, UNHCR news | Refused the request |
| Brazil's daily fire counts (INPE) | No clear open licence |
| Steam, arXiv, Lichess, NSIDC sea ice, The Register | `robots.txt` keeps programs away |
| The New Humanitarian, Climate Home News, Arab News, Daily Sabah | Refused the request |
| Voice of America | Only short blurbs without numbers |
| GDELT | Free and open, but turns programs away after a few questions, and gives links rather than article text |
| NOAA's CO₂ file and NASA's temperature table | `robots.txt` keeps programs out of those folders. Our World in Data already covers both |
| US Bureau of Labor Statistics | Public domain, but `robots.txt` on its API address blocks all programs |
| FAO food price index | The terms say CC BY 4.0, but also bar promoting a business. Ask FAO first |
| Jeff Sackmann's tennis files, TennisDB | Non-commercial use only |
| TML-Database (tennis), ESPN's and the NBA's own addresses | No terms that allow it |
| Bangladesh Bank, BBS, DGHS dengue figures, flood centre | No reuse licence found. Ask for written permission first |
| Ember, OpenAlex, US EIA, OpenAQ | Need a free key. Possible later |
| IOM Missing Migrants | Refused the request |
| Open-Meteo, ACLED, SIPRI, Freedom House, RSF, CoinGecko, TMDB | No commercial use on the free terms |
| Stock prices, live cricket scores, box office | No free source that allows republishing |
| Statista's daily charts | CC BY-ND: no changes, so no figure of our own from them |
| Visual Capitalist, FlowingData, The Pudding, YouGov, Guinness World Records | No licence that lets us rebuild their numbers. Good for ideas: find the original data |
| iNaturalist, Open Food Facts, Project Gutenberg, New Scientist | `robots.txt` keeps programs away |
| Austin's animal shelter | Stopped in May 2025 |
| UPI Odd News | Refused the request |
| Sky News Strange, Smithsonian, ScienceAlert, Nautilus, Phys.org, Pew Research | Their feeds have too little text to make a figure |
| [NewsNow](https://github.com/newsnext/newsnow) (read on 3 January 2027) | Its code is MIT, but it collects headlines from about 45 mostly Chinese sites, not statistics, and its licence doesn't cover them. Weibo, Zhihu, Bilibili, Hupu and Sputnik keep programs away in `robots.txt`; Product Hunt bars commercial use. Hacker News has a free, open interface and is the only one worth another look |
| NewsAPI.org | Its free plan is for development only |

Reporters may still cite any of these. The limits above are about reading them automatically.

## Weather

[MET Norway](https://api.met.no/doc/TermsOfService) (CC BY 4.0) gives the forecasts for `/weather` and the front page. It needs no key and allows commercial use and ads. Terms read on 23 December 2026. They ask for:

- **A name and contact in every request.** Ours is `PieBook/1.0` and the site's address.
- **No repeat before the last answer expires,** about half an hour. We ask once an hour for all visitors together, five cities at a time.
- **Credit** under the figure, and no name or logo that looks like theirs or Yr's.

The website reads it, not the worker, so it needs no AI, database or moderator. It gives no storm or flood warnings on purpose: a late or wrong one could hurt someone.

## Adding one

- **Official data:** add a function to `worker/piebook/official.py` or `opendata.py` and list it in `STORIES` with its section. Ready-made designs in `stats.py`:
  - `trend_story()`: one measure over time
  - `seasons_story()`: this year's months beside earlier years
  - `same_month_story()`: the newest month against the same month of every year
  - `heat_story()`: every month of every year
  - `parts_story()`: what a total was made of over time
  - `race_story()`: several places over time
  - `ranking_story()`: places compared
- **Trusted source:** add its web address to the `sources` table in a new file in `supabase/migrations`.
- Then run `python -m piebook --dry-run` in `worker` to see the headlines it would make.
