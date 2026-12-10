import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // 대회 시각·제한 시간을 서버 시각으로 판단하므로 페이지를 캐시하지 않는다.
  // 캐시가 남으면 "시작 전"인 대회가 시작된 뒤에도 "시작 전"으로 보일 수 있다.
  headers: async () => [
    {
      source: '/:path*',
      headers: [{ key: 'Cache-Control', value: 'no-store, must-revalidate' }],
    },
  ],
};

export default nextConfig;
