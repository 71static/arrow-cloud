/** Short human date, e.g. "Jun 30, 2026". */
export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Short content-hash for display: "sha256-1a2b3c…". */
export function shortHash(hash: string): string {
  const body = hash.replace(/^sha256-/, '');
  return `sha256-${body.slice(0, 8)}…`;
}

/** Compact relative time, Linear-style: "just now", "5m", "2h", "3d", else a date. */
export function timeAgo(d: Date | string): string {
  const then = new Date(d).getTime();
  const secs = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (secs < 45) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return formatDate(d);
}
