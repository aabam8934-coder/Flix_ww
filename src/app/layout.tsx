import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FLIX RDP — GitHub Actions for Windows",
  description: "Securely dispatch and monitor authorized Windows GitHub Actions workflows.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
