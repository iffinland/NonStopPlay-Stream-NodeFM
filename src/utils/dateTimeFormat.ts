/* ============================================================
 * NodeFM Station — Shared Date Formatters
 *
 * Creating an Intl.DateTimeFormat loads timezone data and costs far more than
 * using one. Schedule lists format hundreds of times with a few different
 * formats, so each format is created once. An invalid timezone throws and
 * is never stored.
 * ============================================================ */

const formatters = new Map<string, Intl.DateTimeFormat>();

export function dateTimeFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale}${JSON.stringify(options)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    formatters.set(key, formatter);
  }
  return formatter;
}
