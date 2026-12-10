'use client';
/** 브라우저용 Supabase 클라이언트.
 *  publishable(anon) 키만 쓴다. 이 키는 공개되어도 되는 값이다(공고 4.1절 3번).
 *  로그인·로그아웃에만 쓰고, 데이터 읽기·쓰기는 서버 라우트를 거친다. */
import { createBrowserClient } from '@supabase/ssr';

export function supabaseBrowser() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
