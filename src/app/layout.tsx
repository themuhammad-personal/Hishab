import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { SwRegister } from "@/components/SwRegister";
import { AppProvider } from "@/lib/store";
import "./globals.css";

const hind = localFont({
  src: [
    { path: "./fonts/hind_siliguri_regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/hind_siliguri_medium.ttf", weight: "500", style: "normal" },
    { path: "./fonts/hind_siliguri_semibold.ttf", weight: "600", style: "normal" },
    { path: "./fonts/hind_siliguri_bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-hind",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "হিসাব — আপনার খাতা, আপনার নিয়ন্ত্রণে", template: "%s · হিসাব" },
  description: "বাংলা-প্রথম ব্যক্তিগত হিসাবের অ্যাপ: আয়-খরচ, বাকির খাতা, ওয়ালেট, বাজেট ও রিপোর্ট এক জায়গায়।",
  applicationName: "হিসাব",
  appleWebApp: { capable: true, title: "হিসাব", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#F7F8F3",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Runs before paint so dark-mode users never see a white flash.
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem('hishab:settings')||'{}');var t=s.theme||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bn" className={hind.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">
        <SwRegister />
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
