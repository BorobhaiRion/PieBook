/** A full web address with only one reading: no backslashes, spaces or user names. */
export const isPlainLink = (url: string) =>
  /^https?:\/\/[^\\\s@]+$/i.test(url.split(/[?#]/)[0]) && !/[\\\s]/.test(url) && URL.canParse(url);
