'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function OrgNav({ orgSlug, pendingCount = 0 }: { orgSlug: string; pendingCount?: number }) {
  const path = usePathname();
  const base = `/dashboard/${orgSlug}`;
  const tabs = [
    { href: base, label: 'Systems', badge: 0 },
    { href: `${base}/drift`, label: 'Drift', badge: 0 },
    { href: `${base}/review`, label: 'Review', badge: pendingCount },
    { href: `${base}/members`, label: 'Members', badge: 0 },
    { href: `${base}/tokens`, label: 'Tokens', badge: 0 },
    { href: `${base}/settings`, label: 'Settings', badge: 0 },
    { href: `${base}/billing`, label: 'Billing', badge: 0 },
  ];

  function isActive(href: string): boolean {
    if (href === base) return path === base || path.startsWith(`${base}/systems`);
    return path.startsWith(href);
  }

  return (
    <nav className="flex items-center gap-1 border-b border-line">
      {tabs.map((t) => {
        const active = isActive(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition-colors ${
              active
                ? 'border-accent font-medium text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {t.label}
            {t.badge > 0 && (
              <span className="rounded-full bg-amber-500/15 px-1.5 text-xs font-medium text-amber-700">
                {t.badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
