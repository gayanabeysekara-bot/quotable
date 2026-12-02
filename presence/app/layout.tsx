import type { Metadata, Viewport } from "next";
import { GOOGLE_FONTS_HREF, GOOGLE_FONTS_STYLES_HREF } from "@/lib/tokens";
import "./globals.css";

export const metadata: Metadata = {
  title: "Presence by Wellnox Studio — Faceless Personal Brand Videos",
  description:
    "Presence is Wellnox Studio's cloud studio for executives and experts: type the idea, pick your colours, hit generate. Be Presence. Be Present. Be There.",
  icons: { icon: "data:," },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href={GOOGLE_FONTS_HREF} rel="stylesheet" />
        <link href={GOOGLE_FONTS_STYLES_HREF} rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
