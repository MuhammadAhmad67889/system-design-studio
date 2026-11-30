import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { AppShell } from "@/components/layout/AppShell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "System Design Studio — Learn how systems scale",
  description:
    "Interactive system design lessons with animated architecture simulations, practice quizzes, a visual Design Lab, cheatsheets and case studies.",
};

/*
 * Runs before first paint so the page never flashes the wrong theme.
 * Mirrors ThemeProvider's mode logic exactly: the stored
 * `sds-theme-mode` wins (light / dark / system, where system reads
 * the device setting); with nothing stored, dark is the default,
 * and an older `sds-theme` pick is honoured as a fallback. It also
 * adds `.reduce-motion` to <html> when the stored motion choice is
 * `reduce`, so that choice survives a reload. The provider takes
 * over from here on mount.
 */
const themeScript = `
 try {
 var mode = localStorage.getItem('sds-theme-mode');
 var theme = 'dark';
 if (mode === 'light' || mode === 'dark') {
 theme = mode;
 } else if (mode === 'system') {
 if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
 theme = 'dark';
 } else {
 theme = 'light';
 }
 } else {
 var legacy = localStorage.getItem('sds-theme');
 if (legacy === 'light' || legacy === 'dark') {
 theme = legacy;
 }
 }
 document.documentElement.classList.toggle('dark', theme === 'dark');
 document.documentElement.classList.toggle('light', theme === 'light');
 if (localStorage.getItem('sds-reduce-motion') === 'reduce') {
 document.documentElement.classList.add('reduce-motion');
 }
 } catch (e) {}
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plexMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen bg-bg font-sans text-ink">
        <ThemeProvider>
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
