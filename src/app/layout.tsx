import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stack Foundry — one-tap tower arcade",
  description:
    "Stack Foundry is a one-tap arcade game: drop sliding layers onto your tower, trim the overhang, chain perfect drops and climb the leaderboard.",
  applicationName: "Stack Foundry",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Stack Foundry" },
};

export const viewport: Viewport = {
  themeColor: "#070b1c",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#070b1c] text-slate-100 antialiased overscroll-none select-none">{children}</body>
    </html>
  );
}
