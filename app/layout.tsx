import type { Metadata } from "next";
import { Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { TopNav } from "@/components/layout/TopNav";
import { Footer } from "@/components/layout/Footer";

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
 * Mirrors ThemeProvider's readInitialTheme exactly: the stored
 * `sds-theme` value wins; with nothing stored, the system preference
 * decides. The provider takes over from here on mount.
 */
const themeScript = `
 try {
 var theme = localStorage.getItem('sds-theme');
 if (theme !== 'dark' && theme !== 'light') {
 theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
 }
 if (theme === 'dark') document.documentElement.classList.add('dark');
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
      <body className="flex min-h-screen flex-col bg-bg font-sans text-ink">
        <ThemeProvider>
          <TopNav />
          <main id="main-content" className="w-full flex-1">
            {children}
          </main>
          <Footer />
        </ThemeProvider>
      </body>
    </html>
  );
}
