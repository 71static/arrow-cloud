import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Arrow Cloud — hosted design-system registry',
  description:
    'Publish one design system, reference it as @org/system from every repo. Drift analytics and governance for teams running Arrow.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
