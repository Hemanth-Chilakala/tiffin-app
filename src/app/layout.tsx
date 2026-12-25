import type { ReactNode } from "react";

export const metadata = {
  title: "Tiffin",
  description: "The next time you call home, you'll have something to say.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
