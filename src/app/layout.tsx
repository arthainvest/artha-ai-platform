import type { Metadata } from "next";
import { BRAND_CONFIG } from "@/config/brand";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: BRAND_CONFIG.displayName,
    template: `%s · ${BRAND_CONFIG.displayName}`,
  },
  description: BRAND_CONFIG.description,
  icons: {
    icon: BRAND_CONFIG.favicon.path,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const clerkPublishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-canvas text-foreground flex flex-col">
        <AppProviders clerkPublishableKey={clerkPublishableKey}>
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
