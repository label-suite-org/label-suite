/** Stored campaign slugs, such as types (`earned_media`) and lead pipeline stages (`identified`), shown as words. */
export function campaignTypeLabel(value: string): string {
  if (/[A-Z]/.test(value) || !/[_a-z]/.test(value)) return value;
  const words = value.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
