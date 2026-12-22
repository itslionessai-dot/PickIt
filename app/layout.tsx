import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://www.pickit.co.zw"),
  title: { default: "PickIt | Choose Your Side", template: "%s | PickIt" },
  description: "PickIt is Zimbabwe’s peer-to-peer (P2P) betting and challenge platform. Choose your side, challenge a friend and bring the competition to life.",
  applicationName: "PickIt",
  openGraph: {
    title: "PickIt | Choose Your Side",
    description: "Zimbabwe’s P2P betting platform. Make your pick, challenge your people and back your side.",
    url: "https://www.pickit.co.zw",
    siteName: "PickIt",
    type: "website"
  },
  robots: { index: true, follow: true },
  icons: { icon: "/favicon.svg" }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#070b0a"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
