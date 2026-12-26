/** What someone who applies wants to write. Kept as the first line of their application, so the database needs no change. */
export const WISHES = { news: "News figures", columns: "Columns", both: "Both" } as const;
export type Wish = keyof typeof WISHES;
export const isWish = (v: string): v is Wish => Object.hasOwn(WISHES, v);

const LINE = "Wants to write: ";
export const withWish = (wish: Wish, why: string) => `${LINE}${WISHES[wish].toLowerCase()}\n\n${why}`.slice(0, 2000);
/** Older applications don't say, and were all for news. */
export const wantsColumns = (statement: string) => statement.startsWith(`${LINE}columns\n`) || statement.startsWith(`${LINE}both\n`);
