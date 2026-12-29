import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoomScore AI は終わりました",
  description: "寝室の写真の採点は終わりました。",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🌙</text></svg>" />
        <meta name="theme-color" content="#020617" />
      </head>
      <body className="font-sans">{children}</body>
    </html>
  );
}
