import 'server-only';
/** secret 키를 쓰는 Supabase 클라이언트. RLS를 지나친다.
 *
 *  !! 이 파일은 서버에서만 불러야 한다. 'server-only'가 클라이언트 번들에
 *     섞이는 것을 빌드 때 막아 준다.
 *  !! RLS가 걸리지 않으므로, 이것을 쓰는 라우트는 역할·소유권·시각을
 *     반드시 코드에서 다시 검사해야 한다 (공고 2.4절: 서버나 DB가 막아야 함).
 *
 *  쓰는 곳은 네 군데뿐이다.
 *   - 응시 시작: 승인 문항을 읽어 섞어 저장 (응시자는 문항을 직접 못 읽는다)
 *   - 응시 화면: 그 응시의 문항을 정답을 빼고 내려보냄
 *   - 제출: 정답과 맞춰 채점하고 점수를 저장 (응시자는 score를 못 쓴다)
 *   - 정답 보기: 출제자 또는 공개 시각이 지난 뒤의 본인
 */
import { createClient } from '@supabase/supabase-js';

/** 넣은 값이 secret 키가 아니라 공개 키인지 가려낸다.
 *  공개 키가 들어가면 권한이 없어 질의가 조용히 빈 결과를 돌려주므로,
 *  설정이 틀린 것을 알아채지 못한 채 '자료 없음'으로 보이게 된다.
 *  그래서 처음부터 크게 실패하게 만든다. */
function looksLikePublishableKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true;
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
      );
      return payload?.role === 'anon';
    } catch {
      return false;
    }
  }
  return false;
}

export function supabaseAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!key) throw new Error('SUPABASE_SECRET_KEY 환경 변수가 없습니다.');
  if (looksLikePublishableKey(key)) {
    throw new Error(
      'SUPABASE_SECRET_KEY 에 publishable(anon) 키가 들어 있습니다. ' +
        'Supabase의 secret 키(옛 이름 service_role)를 넣어야 합니다.',
    );
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
