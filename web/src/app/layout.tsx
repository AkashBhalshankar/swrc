import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Telugu } from "next/font/google";
import "./globals.css";
import { PrefsProvider } from "@/lib/i18n";
import Prefs from "@/components/Prefs";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const telugu = Noto_Sans_Telugu({
  variable: "--font-telugu",
  subsets: ["telugu", "latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SRWC Meeting",
  description: "Shalom Revival Worship Center meetings",
};

export const viewport: Viewport = { themeColor: "#1F4D3A" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${telugu.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <PrefsProvider>
          <Prefs />
          {children}
        </PrefsProvider>
      </body>
    </html>
  );
}
