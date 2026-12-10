import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "災害救援金 on XRPL",
  description:
    "災害救援金を XRPL 上でルールどおりに配り、期限付きで追跡できる支援に変える PoC",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja">
      {/* ブラウザ拡張(ColorZilla 等)が body に属性を足して hydration 警告が出るのを抑える */}
      <body
        className="bg-white text-zinc-900 antialiased"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
