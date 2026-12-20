import type { Viewport } from 'next';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Inter } from 'next/font/google';
import './globals.css';
import { DarkModeProvider } from '@/components/DarkModeProvider';
import { OfflineIndicator } from '@/components/ui/OfflineIndicator';
import { PwaRegister } from '@/components/PwaRegister';
import NextTopLoader from 'nextjs-toploader';
import { Analytics } from '@vercel/analytics/react';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#121212' },
  ],
};

export const metadata: Metadata = {
  title: {
    template: '%s | BMS Bagus',
    default: 'BMS - Bagus Management System',
  },
  description:
    'Aplikasi manajemen inventory yang komprehensif, efisien, dan mudah digunakan untuk memonitor stok barang, melacak riwayat transaksi, serta menghasilkan laporan bisnis secara real-time.',
  icons: {
    icon: [
      { url: '/favicon-32x32.png?v=2', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png?v=2', sizes: '16x16', type: 'image/png' },
      { url: '/favicon.ico?v=2' },
    ],
    apple: '/icon-192x192.png?v=2',
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <link
            rel="preconnect"
            href={process.env.NEXT_PUBLIC_SUPABASE_URL}
            crossOrigin="anonymous"
          />
        )}
        <meta name="color-scheme" content="light dark" />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
            try {
              var t = null;
              try { t = localStorage.getItem('theme'); } catch(e) {}
              var hasOverride = t === 'dark' || t === 'light';
              var meta = document.querySelector('meta[name="color-scheme"]');
              if (meta) {
                meta.setAttribute('content', hasOverride ? t : 'light dark');
              }
              var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
              var theme = hasOverride ? t : (prefersDark ? 'dark' : 'light');
              document.documentElement.classList.remove('light', 'dark');
              document.documentElement.classList.add(theme);
            } catch(e) {}
          `,
          }}
        />
      </head>
      <body className={`${inter.className} min-h-screen transition-colors`}>
        <NextTopLoader color="#db4a2c" showSpinner={false} />
        <DarkModeProvider>
          <PwaRegister />
          {children}
          <OfflineIndicator />
        </DarkModeProvider>
        <Analytics />
      </body>
    </html>
  );
}
