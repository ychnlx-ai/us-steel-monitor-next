import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "미국 철강 수입 및 규제 모니터", description: "US Census 수입통계, 관세청 수출통계, UN Comtrade, Federal Register 공시로 보는 미국 철강 시장" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
