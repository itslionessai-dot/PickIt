import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = "https://www.pickit.co.zw";

const websiteStructuredData = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "PickIt",
  alternateName: "PickIt Zimbabwe",
  url: siteUrl,
  description:
    "PickIt is a challenge platform from Clan Tech. Create a challenge, choose your side and invite an opponent."
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "PickIt | Choose Your Side",
    template: "%s | PickIt"
  },
  description:
    "Discover PickIt, a challenge platform from Clan Tech. Create a challenge, choose your side and invite an opponent.",
  applicationName: "PickIt",
  alternates: {
    canonical: "/"
  },
  openGraph: {
    title: "PickIt | Choose Your Side",
    description:
      "Create a challenge, choose your side and invite an opponent. Discover PickIt, a Clan Tech experience.",
    url: siteUrl,
    siteName: "PickIt",
    type: "website"
  },
  twitter: {
    card: "summary",
    title: "PickIt | Choose Your Side",
    description:
      "Create a challenge, choose your side and invite an opponent. Discover PickIt, a Clan Tech experience."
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
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(websiteStructuredData)
          }}
        />
        {children}
      </body>
    </html>
  );
}
