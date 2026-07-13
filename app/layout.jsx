import { Analytics } from "@vercel/analytics/next";
import { SITE_URL } from "@/lib/seed";

const TITLE = "ChartRank — Can you actually read charts?";
const DESCRIPTION = "Daily chart challenge. Same market for everyone, one attempt, graded on skill not luck. Prove your rank.";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "ChartRank",
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "ChartRank — daily chart challenge" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0B0E14" }}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
