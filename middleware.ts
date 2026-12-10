/** Supabase 세션 갱신 (강의 8장 방식)
 *
 *  서버 컴포넌트는 쿠키를 쓸 수 없어서, 만료가 가까운 토큰을 갱신할 곳이 없다.
 *  미들웨어에서 getUser()를 한 번 불러 갱신된 쿠키를 응답에 실어 보낸다.
 *  이게 없으면 한참 뒤에 돌아온 사용자가 로그아웃된 것처럼 보인다.
 *
 *  여기서는 인가 판단을 하지 않는다. 접근 제한은 RLS와 서버 라우트가 맡는다
 *  (docs/DESIGN.md 1절). 미들웨어를 권한 검사에 쓰면 우회 경로가 생기기 쉽다.
 */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // 이 호출이 필요한 토큰 갱신을 일으킨다. 결과는 쓰지 않는다.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // 정적 파일과 이미지 최적화 경로는 건너뛴다
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
