import Link from 'next/link';
import { ArrowMark } from '@/components/brand';

const SURFACES = [
  {
    title: 'Hosted registry',
    body: 'Publish a versioned .arrow once; reference it as @org/system from every repo. The CLI and Action pull it instead of each repo keeping a copy.',
  },
  {
    title: 'Drift analytics',
    body: 'Every arrow check reports counts. See drift over time, the most-broken rules, and a per-repo consistency score — counts only, never your source.',
  },
  {
    title: 'Governance',
    body: 'Orgs, roles, and change review. Decide who can change the shared system, with approval and a full audit log.',
  },
  {
    title: 'Private registries + tokens',
    body: 'Scoped, revocable tokens for CLI and CI to read private systems. Hashed at rest; shown once.',
  },
];

const TIERS = [
  { name: 'Free', price: '$0', note: 'OSS + a public hosted registry', cta: 'Local forever' },
  {
    name: 'Team',
    price: '$99',
    note: 'Private registry, drift analytics, cross-repo sharing',
    cta: 'Start free',
    featured: true,
  },
  {
    name: 'Business',
    price: '$499',
    note: '+ SSO, governance, audit log, multiple systems',
    cta: 'Start free',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    note: '+ SCIM, security review, SLA, on-prem',
    cta: 'Contact',
  },
];

export default function LandingPage() {
  return (
    <main className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2 font-semibold">
          <ArrowMark className="h-6 w-6 text-accent" />
          Arrow Cloud
        </div>
        <nav className="flex items-center gap-3 text-sm">
          <a href="https://github.com/71static/arrow" className="text-muted hover:text-ink">
            Open source
          </a>
          <Link href="/login" className="btn-ghost">
            Sign in
          </Link>
        </nav>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-16 pb-12">
        <p className="pill border-accent/30 text-accent">For teams running Arrow</p>
        <h1 className="mt-5 max-w-3xl text-5xl font-semibold leading-[1.05] tracking-tight">
          One design system. <span className="text-accent">Every repo.</span> Always consistent.
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-muted">
          Arrow keeps a single developer&rsquo;s UI on-system locally and free. Arrow Cloud adds the
          multiplayer layer a team needs: share one <span className="mono">@org/system</span>, watch
          drift over time, and govern who can change it.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/login" className="btn-primary">
            Get started
          </Link>
          <a href="#how" className="btn-ghost">
            How it works
          </a>
        </div>

        <div className="card mono mt-12 max-w-2xl overflow-hidden text-sm">
          <div className="border-b border-line px-4 py-2 text-xs text-muted">arrow.config.json</div>
          <pre className="overflow-x-auto px-4 py-3 leading-relaxed">
            <span className="text-muted">{'{ '}</span>
            <span className="text-accent">&quot;system&quot;</span>: &quot;@acme/web&quot;{' '}
            <span className="text-muted">{'}'}</span>
            {'  '}
            <span className="text-muted"># resolve from the registry</span>
          </pre>
          <div className="border-t border-line px-4 py-3 text-muted">
            <span className="select-none text-accent">$ </span>arrow publish{'\n'}
            <span className="select-none text-accent">$ </span>arrow check src/{' '}
            <span className="text-muted"># pulls @acme/web, reports drift</span>
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-6 py-12">
        <h2 className="text-2xl font-semibold tracking-tight">What teams pay for</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {SURFACES.map((s) => (
            <div key={s.title} className="card p-5">
              <h3 className="font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-12">
        <h2 className="text-2xl font-semibold tracking-tight">Pricing</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-4">
          {TIERS.map((t) => (
            <div
              key={t.name}
              className={`card flex flex-col p-5 ${t.featured ? 'ring-2 ring-accent' : ''}`}
            >
              <div className="text-sm font-medium text-muted">{t.name}</div>
              <div className="mt-2 text-3xl font-semibold tracking-tight">
                {t.price}
                {t.price.startsWith('$') && t.price !== '$0' && (
                  <span className="text-base font-normal text-muted">/mo</span>
                )}
              </div>
              <p className="mt-3 flex-1 text-sm text-muted">{t.note}</p>
              <Link
                href="/login"
                className={`mt-5 ${t.featured ? 'btn-primary' : 'btn-ghost'} w-full`}
              >
                {t.cta}
              </Link>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">
          Annual billing is two months free. Seats beyond five are $15/mo each on Team.
        </p>
      </section>

      <footer className="mx-auto max-w-6xl px-6 py-12 text-sm text-muted">
        <div className="border-t border-line pt-6">
          The Arrow engine, CLI, MCP server, and Action are Apache-2.0 and free forever. Arrow Cloud
          is the hosted, multiplayer layer. A 71static product.
        </div>
      </footer>
    </main>
  );
}
