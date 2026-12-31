import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, DM_Sans } from "next/font/google";
import { SITE } from "@/data/site";
import { themeScript } from "@/lib/theme-script";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], weight: ["600", "700", "800"] });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: {
    default: "SellEx | Sell Old Phones Online with Clear Pricing",
    template: "%s | SellEx",
  },
  description:
    "Sell your used smartphone in Bengaluru. Choose your model, answer a few condition questions, see your price and book a doorstep pickup.",
  openGraph: {
    type: "website",
    siteName: "SellEx",
    locale: "en_IN",
    images: [{ url: "/images/sellex-three-phones.png", width: 715, height: 820, alt: "Smartphones you can sell on SellEx" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#171316",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${bricolage.variable} ${dmSans.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
