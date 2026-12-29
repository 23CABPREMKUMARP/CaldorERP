import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { LanguageProvider } from "@/components/providers/LanguageProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Caldor ERP — Enterprise BOM, Inventory & Procurement Platform",
  description:
    "Production ERP platform for Bill of Materials, R&D material requests, inventory control, procurement, vendor portal, Element14 integration, and OCR document processing.",
};

function isClerkEnabled() {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return Boolean(pk && !pk.includes("your_clerk") && pk.startsWith("pk_"));
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F8FAFC] text-[#111827] dark:bg-[#0B1120] dark:text-[#F8FAFC]">
        <LanguageProvider clerkEnabled={isClerkEnabled()}>
          {children}
          <Toaster position="top-right" richColors closeButton />
        </LanguageProvider>
      </body>
    </html>
  );
}
