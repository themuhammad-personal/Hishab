import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { SwRegister } from "@/components/SwRegister";
import { AppProvider } from "@/lib/store";
import "./globals.css";

// Hind Siliguri (SIL OFL) comes from the @fontsource package already in
// package.json, so a clean clone builds without loose font files in the repo.
// Bengali + Latin subsets keep their unicode-range split from the package CSS.
import "@fontsource/hind-siliguri/400.css";
import "@fontsource/hind-siliguri/500.css";
import "@fontsource/hind-siliguri/600.css";
import "@fontsource/hind-siliguri/700.css";

export const metadata: Metadata = {
  title: { default: "হিসাব — আপনার খাতা, আপনার নিয়ন্ত্রণে", template: "%s · হিসাব" },
  description: "বাংলা-প্রথম ব্যক্তিগত হিসাবের অ্যাপ: আয়-খরচ, বাকির খাতা, ওয়ালেট, বাজেট ও রিপোর্ট এক জায়গায়।",
  applicationName: "হিসাব",
  appleWebApp: { capable: true, title: "হিসাব", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }], apple: [{ url: "/pwa/apple-touch-icon.png", sizes: "180x180" }] },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#F7F8F3",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // lets the layout shrink when the on-screen keyboard opens, so sheet footers stay reachable
  interactiveWidget: "resizes-content",
};

// Runs before paint so dark-mode users never see a white flash.
const themeScript = `(function(){try{var s=JSON.parse(localStorage.getItem('hishab:settings')||'{}');var t=s.theme||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bn" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">
        <AppProvider>
          <SwRegister />
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
