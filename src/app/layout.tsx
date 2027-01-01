import type { Metadata } from "next";
import { Urbanist } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import "./globals.css";

const urbanist = Urbanist({
  variable: "--font-urbanist",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ABC University | Student Management System",
  description: "ABC University Student Management System",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={urbanist.variable}>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
