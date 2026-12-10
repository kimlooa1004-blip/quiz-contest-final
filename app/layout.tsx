import type { Metadata } from 'next';
import './globals.css';
import Footer from '@/components/Footer';

export const metadata: Metadata = {
  title: '퀴즈 대회',
  description: '공정한 온라인 퀴즈 대회',
};

// 대회 시각과 제한 시간을 서버 시각으로 판단하므로 모든 화면을 매번 새로 그린다.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        {children}
        <Footer />
      </body>
    </html>
  );
}
