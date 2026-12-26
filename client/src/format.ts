export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function scoreText(value: number | null | undefined): string {
  return typeof value === 'number' ? value.toFixed(2) : '暂无';
}

export function setPageTitle(...parts: Array<string | null | undefined>): void {
  const filtered = parts.filter((part): part is string => Boolean(part));
  document.title = filtered.length > 0 ? filtered.join(' · ') : '节目评分';
}

export function hasLatinTitle(title: string): boolean {
  return /^[\x20-\x7E]+$/.test(title);
}

/** Event title without the year, for the large editorial lockup. */
export function eventHeadline(name: string, year: string): string {
  const escaped = year.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = name.replace(new RegExp(escaped, 'g'), '').replace(/[·\-/|]/g, ' ').trim();
  return stripped || name;
}
