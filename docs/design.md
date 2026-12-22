# Design guide

PieBook should feel like a serious newspaper whose pictures are figures: white page, black type, thin rules, and colour kept for the data.

## Principles

1. **One story leads.** Its headline and figure are the largest things on the page.
2. **Rules, not boxes.** Thin lines separate stories. A thick black line starts a section. No cards, shadows or gradients.
3. **The figure is the photo.** It gets the space a news photo would.
4. **Show the working.** Every figure names its source. Story pages show the data and who checked it.

## Type

| Use | Face |
|---|---|
| Headlines, story text | Source Serif 4 (in the app: Charter on iOS, the system serif on Android) |
| Everything else | Libre Franklin (in the app: the system font) |

Both are free to use. Next.js serves them from our own site, so readers' browsers don't contact Google.

## Colour

Set once in `web/src/app/globals.css`, and repeated for the app in `mobile/src/lib/theme.ts`.

| Name | Value | Use |
|---|---|---|
| `ink` | `#121212` | Text, main buttons, section rules |
| `muted` | `#5f5f5f` | Times, captions |
| `rule` | `#dcdcdc` | Thin lines |
| `wash` | `#f5f5f4` | The headlines band, loading areas |
| `brand` | `#c2410c` | Topic names, links, the logo's slice, your vote |
| `forecast` | `#92400e` | Forecast labels |

## Figures

- **The headline says what happened** ("World inflation rises to 3.2% in 2025"). The line above the figure says what is measured and its unit. The source goes underneath.
- **One theme** in `web/src/components/Chart.tsx` styles every figure. Reporters choose a type, never colours.
- **Series colours** have a fixed order chosen to stay distinct for colour-blind readers. Don't reorder them.
- **One measure, one colour.** Use several colours only to tell groups apart.
- **Lines may start above zero; bars always start at zero.**
- **Forecasts** are dashed, orange and shaded, with a label and a note. They must never pass for reported facts.
- **Everyone can read them:** each figure has a text label for screen readers, and story pages offer the data as a table.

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

- Up to 1280px wide. Three columns on desktop, two on tablets, one on phones.
- The section bar stays at the top while scrolling, and slides sideways on phones.
- Buttons and main links are at least 40px tall.

## Where this came from

- [Our World in Data](https://ourworldindata.org/) for topic navigation and serif headlines over data.
- [UK government chart guidance](https://brand.design-system.service.gov.uk/data/charts/) for titles, subtitles and units.
- [Datawrapper](https://blog.datawrapper.de/text-in-data-visualizations) and [Flourish](https://flourish.studio/blog/text-in-data-visualization/) on words in charts.
- [Webflow's news-site review](https://webflow.com/blog/news-web-design) on leading with one story.
