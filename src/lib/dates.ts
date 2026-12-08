/** Short month and day, such as "Jun 10". Calendar dates are read in UTC so a due date never shifts by a day. */
export function formatShortDate(value: Date | string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
