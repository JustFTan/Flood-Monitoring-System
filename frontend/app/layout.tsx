import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Flood Monitor",
  description: "IoT-Based Flood Monitoring and Early Warning System",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
