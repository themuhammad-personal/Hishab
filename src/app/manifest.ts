import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "হিসাব — Hishab",
    short_name: "হিসাব",
    description: "আপনার খাতা, আপনার নিয়ন্ত্রণে",
    start_url: "/",
    display: "standalone",
    background_color: "#F7F8F3",
    theme_color: "#145443",
    lang: "bn",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
