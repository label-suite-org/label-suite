/**
 * Grouped en-US digits, such as "1,234,567". A bare `toLocaleString()` follows the runtime's
 * locale, so the server render and the browser's hydration can disagree.
 */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}
