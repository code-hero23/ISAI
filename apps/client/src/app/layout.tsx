import { PostHogProvider } from "@/components/PostHogProvider";
import TQProvider from "@/components/TQProvider";
import { Toaster } from "@/components/ui/sonner";
import { IS_DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { Analytics } from "@vercel/analytics/react";
import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "isaikatcheri",
  description:
    "Turn every device into a synchronized speaker. isaikatcheri is an open-source music player for multi-device audio playback. Host a listening party today!",
  keywords: ["music", "sync", "audio", "collaboration", "real-time"],
  authors: [{ name: "Freeman Jiang" }],
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "isaikatcheri",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={cn(
          geistSans.variable,
          geistMono.variable,
          inter.variable,
          "antialiased font-sans bg-white text-neutral-900 selection:bg-orange-200 selection:text-orange-950"
        )}
      >
        <PostHogProvider>
          <TQProvider>
            {children}
            <Toaster />
            {!IS_DEMO_MODE && <Analytics />}
          </TQProvider>
        </PostHogProvider>
      </body>
    </html>
  );
}
