import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "PickIt | Clan Tech",
  description: "PickIt community challenge platform by Clan Tech."
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
