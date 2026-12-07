/** Stored campaign types include legacy slugs such as `earned_media`; show them as words. */
export function campaignTypeLabel(value: string): string {
  if (/[A-Z]/.test(value) || !/[_a-z]/.test(value)) return value;
  const words = value.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
