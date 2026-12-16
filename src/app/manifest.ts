import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "হিসাব — Hishab",
    short_name: "হিসাব",
    description: "আপনার খাতা, আপনার নিয়ন্ত্রণে — বাংলা-প্রথম, অফলাইনে চলা ব্যক্তিগত হিসাব।",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F7F8F3",
    theme_color: "#145443",
    lang: "bn",
    dir: "ltr",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "নতুন হিসাব", short_name: "যোগ করুন", url: "/transactions?new=1", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "বাকির খাতা", short_name: "বাকি", url: "/dues", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "সহকারী", short_name: "সহকারী", url: "/assistant", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
