import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Tiffin",
  description: "The next time you call home, you'll have something to say.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6eee1",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
