/** The New Year greeting is up for three days, 1 to 3 January 2027 in Bangladesh, and then goes by itself. */
const FROM = Date.parse("2027-01-01T00:00:00+06:00"), DAYS = 3;
export const isNewYear = (now = Date.now()) => now >= FROM && now < FROM + DAYS * 24 * 3600_000;
