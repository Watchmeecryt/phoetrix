import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Space_Grotesk } from 'next/font/google';
import { Shell } from '@/components/Shell';
import './globals.css';

const sans = Space_Grotesk({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-sans' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '600'], variable: '--font-mono' });

const site = process.env.SITE_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000');
const description = 'Live Phoenix perps analytics on Solana: market pulse, screener, funding, live trades and order book, market share against other venues, deposits and withdrawals, a PnL leaderboard, trader profiles and head-to-head Versus.';

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'Phoetrix · Phoenix perps analytics', template: '%s · Phoetrix' },
  description,
  openGraph: { title: 'Phoetrix · Phoenix perps analytics', description, images: [{ url: '/og.png', width: 1200, height: 630 }], type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Phoetrix · Phoenix perps analytics', description, images: ['/og.png'] },
};
export const viewport: Viewport = { themeColor: '#ff7a00', width: 'device-width', initialScale: 1 };

const themeScript = `try{var t=(localStorage.getItem('pt-theme')||localStorage.getItem('es-theme'));if(!t&&window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches)t='light';document.documentElement.dataset.theme=t==='light'?'light':'dark'}catch(e){document.documentElement.dataset.theme='dark'}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
