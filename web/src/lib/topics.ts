/** The site's sections. The database (0020_digs.sql) and the worker (analyze.py, digs.py) use the same names. */
export const TOPICS = [
  { name: "World", slug: "world", short: "World" },
  { name: "Politics", slug: "politics", short: "Politics" },
  { name: "War & conflict", slug: "conflict", short: "Conflict" },
  { name: "Economy", slug: "economy", short: "Economy" },
  { name: "Climate & disasters", slug: "climate", short: "Climate" },
  { name: "Health", slug: "health", short: "Health" },
  { name: "Science & tech", slug: "science", short: "Science" },
  { name: "Society", slug: "society", short: "Society" },
  { name: "Sport", slug: "sport", short: "Sport" },
  { name: "Creative", slug: "creative", short: "Creative" },
  { name: "Digs", slug: "digs", short: "Digs" },
] as const;

/** Sections a reporter can file under. Creative stories only come from moderators' prompts, and Digs from the worker once a week. */
export const FILING_TOPICS = TOPICS.filter((t) => t.name !== "Creative" && t.name !== "Digs");

export type Topic = (typeof TOPICS)[number]["name"];

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug);
export const topicByName = (name: string) => TOPICS.find((t) => t.name === name) ?? TOPICS[0];
