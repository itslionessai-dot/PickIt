Made By Takunda Ngonisa

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://pickit.co.zw"),
  title: {
    default: "PickIt | Choose Your Side",
    template: "%s | PickIt"
  },
  description:
    "PickIt is a challenge platform by Clan Tech. Choose your side, create a challenge and invite someone to take the other side.",
  applicationName: "PickIt",
  openGraph: {
    title: "PickIt | Choose Your Side",
    description: "Choose your side. Challenge a friend. Let the game begin.",
    url: "https://pickit.co.zw",
    siteName: "PickIt",
    type: "website"
  },
  robots: {
    index: true,
    follow: true
  },
  icons: {
    icon: "/favicon.svg"
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#07110e"
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
