import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tambola Live | A little luck. A lot of together.",
  description: "Host a live Tambola game. Call numbers, bring your players together, and celebrate every win.",
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
