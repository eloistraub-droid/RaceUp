import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './styles.css';

export const metadata: Metadata = {
  title: 'RaceUp — Live classroom competition',
  description: 'Join a live classroom quiz or build and host your own.',
  icons: '/raceup.svg',
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body>{children}</body></html>;
}
