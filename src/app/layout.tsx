import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { ClerkProvider } from "@clerk/nextjs";
import {
  enUS,
  enGB,
  hiIN,
  taIN,
  teIN,
  bnIN,
  frFR,
  deDE,
  esES,
  jaJP,
  zhCN,
} from "@clerk/localizations";
import { Toaster } from "sonner";
import { LanguageProvider, type SupportedLocale } from "@/components/providers/LanguageProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const CLERK_LOCALIZATIONS = {
  enUS,
  enGB,
  hiIN,
  taIN,
  teIN,
  bnIN,
  frFR,
  deDE,
  esES,
  jaJP,
  zhCN,
} as const;

export const metadata: Metadata = {
  title: "Caldor ERP — Enterprise BOM, Inventory & Procurement Platform",
  description:
    "Production ERP platform for Bill of Materials, R&D material requests, inventory control, procurement, vendor portal, Element14 integration, and OCR document processing.",
};

function isClerkEnabled() {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return Boolean(pk && !pk.includes("your_clerk") && pk.startsWith("pk_"));
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get("caldor_clerk_locale")?.value as SupportedLocale | undefined;
  const initialLocale: SupportedLocale =
    cookieLocale && cookieLocale in CLERK_LOCALIZATIONS ? cookieLocale : "enUS";

  const body = (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F8FAFC] text-[#111827] dark:bg-[#0B1120] dark:text-[#F8FAFC]">
        <LanguageProvider initialLocale={initialLocale}>
          {children}
          <Toaster position="top-right" richColors closeButton />
        </LanguageProvider>
      </body>
    </html>
  );

  if (isClerkEnabled()) {
    return (
      <ClerkProvider localization={CLERK_LOCALIZATIONS[initialLocale]}>
        {body}
      </ClerkProvider>
    );
  }

  return body;
}
