import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Kalam } from "next/font/google";
import { ToastProvider } from "@/components/ui";
import { INSTITUTION_NAME, PRODUCT_NAME } from "@/lib/constants";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const kalam = Kalam({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-kalam",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${PRODUCT_NAME} — ${INSTITUTION_NAME}`,
  description: `Online assignment submission system for ${INSTITUTION_NAME}.`,
  icons: {
    icon: [{ url: "/logo.svg", type: "image/svg+xml" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${atkinson.variable} ${kalam.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

