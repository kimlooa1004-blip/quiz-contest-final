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

export function supabaseAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY 환경 변수가 없습니다.');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
