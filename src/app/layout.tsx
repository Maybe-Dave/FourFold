import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FourFold",
  description: "FourFold church management app",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
