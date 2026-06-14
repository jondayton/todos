import type { Metadata } from 'next';
import { Geist, IBM_Plex_Mono } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { Toaster } from '@/components/ui/sonner';
import './globals.css';

const geistSans = Geist({
  variable: '--font-sans',
  subsets: ['latin'],
});

const plexMono = IBM_Plex_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'Drift',
  description: 'An Eisenhower todo where tasks move as their time runs out.',
};

// Runs before React hydrates so the saved or system-preferred theme is on
// <html> by first paint — avoids the dark/light flash.
const themeBootstrap = `
  (function () {
    try {
      var stored = localStorage.getItem('drift:theme');
      var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      var theme = stored || (prefersDark ? 'dark' : 'light');
      if (theme === 'dark') document.documentElement.classList.add('dark');
    } catch (_) {}
  })();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // ClerkProvider sits inside <body> rather than wrapping <html> so it plays
  // nicely with Next.js 16 cache components.
  return (
    <html lang="en" className={`${geistSans.variable} ${plexMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ClerkProvider>{children}</ClerkProvider>
        <Toaster position="bottom-right" />
      </body>
    </html>
  );
}
