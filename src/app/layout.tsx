import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  metadataBase: new URL("https://tiffin-516836776248.asia-south1.run.app"),
  title: "Tiffin",
  description: "Every call home starts with “Tinnava?” Too many end there. Tiffin helps you ask the next thing, in Telugu, in your own voice.",
  twitter: { card: "summary_large_image" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2a0b33",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* The first screen needs both: English headline and the Telugu name on her tiffin. Loaded early, so no visible swap. */}
        <link rel="preload" href="/fonts/anek-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/anek-telugu.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
