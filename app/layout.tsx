import type { Metadata } from "next";
import "./kaizen.css";
import "./globals.css";


export const metadata: Metadata = {
  title: "Jafaluan · Know before the queue hits the walkway",
  applicationName: "Jafaluan",
  icons: { apple: "/brand/jafaluan-mark.png" },
  description:
    "Predicts when a launch-day queue will spill into the mall walkway, compares actions, and tells the supervisor the cheapest action and the latest time to start it. All data simulated.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
