/** Whole calendar days from `now` to `opensAt` in local time (1 means tomorrow). */
function calendarDays(now: Date, opensAt: Date): number {
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const b = Date.UTC(opensAt.getFullYear(), opensAt.getMonth(), opensAt.getDate());
  return Math.round((b - a) / 86_400_000);
}

/** A short, coarse "when it opens" line, shown next to the exact opening time. */
export function opensInText(opensAt: Date, now: Date): string {
  const diff = opensAt.getTime() - now.getTime();
  if (diff < 60_000) return 'Opens in less than a minute.';
  const days = calendarDays(now, opensAt);
  if (days === 1) return 'Opens tomorrow.';
  if (days >= 2) return `Opens in about ${days} days.`;
  const minutes = Math.max(1, Math.round(diff / 60_000));
  if (minutes < 60) return `Opens in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  const hours = Math.max(1, Math.round(diff / 3_600_000));
  return `Opens in about ${hours} ${hours === 1 ? 'hour' : 'hours'}.`;
}
