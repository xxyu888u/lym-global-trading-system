import type { Metadata } from "next";
import { AuthProvider } from "@/components/clerk-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "LYM Global — Digital Discovery",
  description: "A global platform for discovery, communities, and advertising partnerships.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><AuthProvider>{children}</AuthProvider></body></html>;
}
