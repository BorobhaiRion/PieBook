# Design guide

PieBook should feel like a serious newspaper whose pictures are figures: white page, black type, thin rules, and colour kept for the data.

## Principles

1. **One story leads.** Its headline and figure are the largest things on the page.
2. **Plain boxes and rules.** Each story in a grid sits in its own thin grey box, so it is easy to tell apart. The lead story has none, because it stands alone. A thick black line starts a section. No shadows, rounded corners or gradients.
3. **The figure is the photo.** It gets the space a news photo would.
4. **Show the working.** Every figure names its source. Story pages show the data and who checked it.

## Type

| Use | Face |
|---|---|
| Headlines, story text | Source Serif 4 (in the app: Charter on iOS, the system serif on Android) |
| Everything else | Libre Franklin (in the app: the system font) |

Stories are set at 20 pixels on computers and 18 on phones, in lines of about 65 characters. Captions and bylines are 13 pixels, never smaller.

Both are free to use. Next.js serves them from our own site, so readers' browsers don't contact Google.

## Colour

Set once in `web/src/app/globals.css`, and repeated for the app in `mobile/src/lib/theme.ts`.

| Name | Value | Use |
|---|---|---|
| `ink` | `#121212` | Text, main buttons, section rules |
| `muted` | `#5f5f5f` | Times, captions |
| `rule` | `#dcdcdc` | Thin lines |
| `wash` | `#f5f5f4` | The headlines band, loading areas |
| `brand` | `#c2410c` | Topic names, links, the logo's slice, your vote, the numbers of "Most upvoted" |
| `forecast` | `#92400e` | Forecast labels |
| `creative` | `#6d28d9` | The line under Creative in the section bar |
| `columns` | `#0f766e` | The line under Columns in the section bar, and the columns feed |

## Figures

### Choosing one

"Best fit" and the AI follow these rules (`recommend()` in `figure.ts` and `figure.py`). The AI may choose another when the story calls for it; if its choice doesn't suit the data, best fit takes over.

| The data | Figure |
|---|---|
| 4 or more moments in time | **Line** |
| 2 or 3 moments | **Column** |
| Amounts compared | **Bar**, grouped when there are groups |
| Two dates for 3 or more places | **Before and after** (dumbbell) |
| 2 or 3 shares adding up to 100% | **Pie**. 4 to 6 become 100 squares, 7 to 20 a treemap |
| Several totals, each split into shares | **Stacked** |
| Many groups at many points | **Heatmap** |
| Over 25 separate names | **Dot crowd**. A histogram is chosen by hand |
| Two numbers for each name | **Scatter** |
| Starts and ends | **Timeline** (Gantt) |
| How a total builds up | **Area**, chosen by hand or by the AI |
| Amounts where the largest is over 100 times the smallest | **Huge gaps**: dots on a scale where each step is 10 times more, with the numbers printed |
| 6 or more even steps with a clear trend | **Forecast**, chosen by hand or by the AI |

Eighteen more are drawn by PieBook itself. Best fit picks many of them too; the rest are chosen by hand, by the AI or by the official-data code:

| To show | Figure |
|---|---|
| Where in the world a number is high or low | **World map** |
| Who rose and who fell between two moments | **Slope** |
| Who overtook whom | **Ranking race** |
| Shares that readers can count | **100 squares** |
| Which years were above or below normal | **Stripes** |
| This year against every earlier one | **Spotlight** |
| Where one country stands among all | **Dot crowd** |
| The distance between two groups | **Gap** |
| Many parts of one whole | **Treemap** |
| How much went from where to where | **Flow** (Sankey) |
| Parts that swell and shrink over time | **Stream** |
| A number for every day | **Calendar** |
| Months or hours, when some are much higher | **Rose** |
| The course of a year in several places | **Ridges** |
| Men and women by age | **Age pyramid** |
| What was added and taken away between two totals | **Waterfall** |
| Counts of people | **People** |
| Totals by country | **Bubble map**. A filled map is for shares, because it makes large countries look important |

The database refuses drawing instructions that calculate or load anything, so a stored figure only names one of these. `figure-special.ts` and `figure-more.ts` in `web/src/lib` work out the drawing. Map outlines are simplified from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) (public domain), which draws borders as they are controlled on the ground. They live in `world.json`, which loads only for maps.

Left out on purpose: 3D and gauges (hard to read truthfully), and two different scales on one figure (misleading).

### Rules

- **The headline says what happened** ("World inflation rises to 3.2% in 2025"). The line above the figure says what is measured and its unit. The source goes underneath.
- **One theme** in `web/src/lib/chart-theme.ts` styles every figure. Reporters choose a type, never colours.
- **No axis title that repeats its labels.** A list of countries doesn't need "Country" beside it, and years don't need "Year". Bare numbers such as age groups keep theirs. The data table always shows it.
- **Dates are written out:** "Dec 2024", not "2024-12".
- **Lines with more than 24 points have no dots.** They still answer to the pointer.
- **Labels are about 12 pixels wherever they appear.** Each place on the site gets a drawing made for its width (`FRAMES` in `figure-image.ts`). `text-width.ts` holds the typeface's real letter widths, so names aren't cut short.
- **Series colours** have a fixed order chosen to stay distinct for colour-blind readers. Don't reorder them.
- **One measure, one colour.** Use several colours only to tell groups apart.
- **The headline's row stands out.** The bar, column, dot or line that the headline names first has the full colour and a bold name; the others are a lighter tint of it, or thinner. When it names none, all look the same.
- **Values are printed, not read off an axis,** on up to 15 bars or 12 columns, where they fit. More than that, the axis comes back.
- **A line's newest value is marked** with a dot and its number, and so is its highest point when there is room for both.
- **Two amounts are written out large,** each over a slim bar in proportion. Two plain bars alone say little.
- **No icons beside labels.** Research on pictures in charts found no gain in that place, and many things have no fitting icon, which makes the others look more important.
- **Lines may start above zero; bars always start at zero.**
- **Forecasts** are dashed, orange and shaded, with a label and a note. They must never pass for reported facts.
- **Everyone can read them:** each figure has a text label for screen readers, and story pages offer the data as a table.

## Finding your way

- **The day in numbers comes first:** up to four large numbers from four sections. A number only appears when its headline has it and its figure proves it (`key-number.ts`). Its label never drops "to" or "by": falling to 3.7% is not falling by 3.7%. One line of weather stands below. On phones the strip swipes.
- **The lead earns its place.** A story with 3 votes or more leads. Otherwise the richest figure of the newest half day does, never one with two values, and a sports match only when nothing else can (`front.ts`).
- **Every section shows something:** one card and a few headlines each, under the day's news.
- **No story appears twice** in the page's lists. The number strip points to stories further down.
- **Weather is a comparison:** cities on one temperature scale, warmest first. No city is the default. The one a signed-in reader chose is picked out, and theirs alone. No weather icons.
- **One thing to do:** the daily "Which is higher?" game (`quiz.ts`), on the page's only dark band. Never about war, health, disasters or refugees: suffering is not a game.
- **The front page fills its width:** two story cards sit under the lead, next to the headlines.
- **Cards line up.** Cards in a row share the same lines for headline, figure, summary and byline.
- **The whole card opens the story.** Topic, writer, vote and share keep their own taps. The app's figures open their story too.
- **The section bar stays.** The pie slides in as a way home once the big logo has scrolled off. On phones the bar fades where there is more to swipe to, and the current section moves into view.
- **A story opens with its number,** set large, beside what it compares with. It ends with one large next figure and three more, from its own section first.

## The columns feed

`/columns` looks different from the news on purpose, because it is people speaking for themselves. It is the one page with round corners and a tint.

- **The person comes first:** initials in their own colour, name, time, and a Follow button. Then their words, then the figure.
- **One post under the other,** like a social feed. Phones get a row of writers to tap, wide screens a list at the side.
- **No made-up popularity.** It shows no likes or counts, because columns have none.
- **In the section bar,** Creative and Columns come last. They look like the other sections, but always stand on a line of their own colour, pale until the page is open: they are not the news of the day.

## The workspace

The pages behind the sign-in: Profile, Moderate and Admin.

- **One menu, by role.** At the side on computers. On phones, one row chooses the area and the next the page. People only see what they can use.
- **An orange count means it waits for you.** A grey one is only information.
- **The overview starts with what needs doing,** each with a button that goes straight there.
- **One black button for the main thing to do** (`.btn`). The rest are outlined (`.btn-quiet`).
- **Red only refuses or removes:** outlined on the page (`.btn-danger-quiet`), solid where it asks to be sure (`.btn-danger`).
- **Ask before a step that is hard to undo** (`ConfirmButton.tsx`). Say what will happen, and repeat the verb on the final button.
- **One story at a time.** The decision buttons stay in view. Saying no opens the reasons in the same place, with sentences the writer or the AI can act on.
- **What is known, and what isn't:** a tick for checks that passed, an exclamation mark for ones to look at, a question mark for what only a person can judge.
- **The review pie** fills a slice for each decision someone makes that day. The count stays in their own browser.
- **The ring around someone's initials is a pie of their own work:** the filled part is published. The page says the numbers in words too.
- **The history is a list of sentences** under the day they happened: who, what, whom, and the feedback that was given.
- **No scores for speed and no ranking of moderators.** They would reward careless approvals.

## Motion

- **It explains, or it goes.** Figures uncover along their axis, so lines draw and bars grow. A figure grows from its card into its story, so readers see it is the same one.
- **Short:** under a second, and never in the way of reading. What is on the first screen shows at once.
- **Always optional.** Everything stops when a device asks for less motion.
- **In the app:** a small vibration for votes and new pages, grey blocks while loading, and a swipe to the next story.

## Two measures against each other

- One dot per country. The countries in the question are orange and larger, the rest grey-blue, because they are only the background.
- At most 11 names. Those in the question always get one, on whichever side of the dot has room. The rest appear when a reader points at a dot.
- An axis on which most countries huddle at one end, such as income, gets uneven steps and says so.
- Never two number axes on one line figure. Measures in different units all start at 100 instead.

## Guess the number

- Grey band, black rule on top, one very large number that follows the slider. The button works only once the slider has moved, so nobody sends the starting value by accident.
- After the guess: the real number is orange, the reader's guess black, and the readers' middle guess a ring. Each is named with its value below, so colour is never the only sign.
- The share card is black with a question mark on the slider. It never shows the answer.

## Share cards

- Same parts in the same order as a story: section, headline, what is measured, figure, source.
- Always carry the source, the date and the forecast label, because a picture travels without its page.
- Pies print their numbers in the labels, since a picture has no hover.
- Long headlines get smaller type, then an ellipsis. Aim for under 90 characters.

## Words

- Sentence case everywhere. No capitals for emphasis.
- Headlines use the present tense and carry the number.
- Automated stories say so in the byline.
- Buttons say what they do: "Submit story", "Send back with feedback".

## Layout

- Up to 1280px wide, with 48px of empty space at the sides on computers, 32 on tablets and 20 on phones (`.page-sides`). Three columns on desktop, two on tablets, one on phones.
- The section bar stays at the top while scrolling, and slides sideways on phones.
- Buttons and main links are at least 40px tall.

## Where this came from

- [Our World in Data](https://ourworldindata.org/) for topic navigation and serif headlines over data.
- [UK government chart guidance](https://brand.design-system.service.gov.uk/data/charts/) for titles, subtitles and units.
- [Datawrapper](https://blog.datawrapper.de/text-in-data-visualizations) and [Flourish](https://flourish.studio/blog/text-in-data-visualization/) on words in charts.
- [Webflow's news-site review](https://webflow.com/blog/news-web-design) on leading with one story.
