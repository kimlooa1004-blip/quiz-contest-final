import 'server-only';
/** 서버용 Supabase 클라이언트 — 로그인한 사용자의 권한으로 동작한다.
 *  publishable 키 + 사용자 세션을 쓰므로 RLS가 그대로 걸린다(강의 8장 방식).
 *  서버 라우트에서 이것을 먼저 쓰고, 꼭 필요한 곳에서만 admin.ts를 쓴다. */
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            for (const { name, value, options } of list) store.set(name, value, options);
          } catch {
            // 서버 컴포넌트에서는 쿠키를 쓸 수 없다. 미들웨어가 갱신하므로 무시한다.
          }
        },
      },
    },
  );
}

/** 지금 로그인한 사용자. 없으면 null. */
export async function currentUser() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  return data.user ?? null;
}

export type Profile = { user_id: string; display_name: string; role: 'setter' | 'player' };

/** 지금 로그인한 사용자의 프로필. 역할을 아직 안 정했으면 null. */
export async function currentProfile(): Promise<Profile | null> {
  const user = await currentUser();
  if (!user) return null;
  const sb = await supabaseServer();
  const { data } = await sb
    .from('qz_profiles')
    .select('user_id, display_name, role')
    .eq('user_id', user.id)
    .maybeSingle();
  return (data as Profile | null) ?? null;
}
