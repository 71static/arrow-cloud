const COLORS: Record<string, string> = {
  published: 'bg-emerald-500',
  pending: 'bg-amber-500',
  rejected: 'bg-rose-500',
  draft: 'bg-gray-400',
};

/** Small Linear-style status indicator. */
export function StatusDot({ status, className = '' }: { status: string; className?: string }) {
  return (
    <span
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${COLORS[status] ?? 'bg-gray-400'} ${className}`}
      title={status}
      aria-label={status}
    />
  );
}
