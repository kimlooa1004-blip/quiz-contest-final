/** 답안 제출 (공고 2.2절 5번·6번)
 *
 *  채점과 제출 시각 기록은 DB 함수 qz_submit_attempt 가 한 트랜잭션에서 한다.
 *  사용자 토큰으로 부르므로 함수 안의 auth.uid()가 본인인지 확인한다. */
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { bad, ok, readJson } from '@/lib/http';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = await currentUser();
  if (!user) return bad('로그인이 필요합니다.', 401);

  const body = await readJson(req);
  const raw = body.answers;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('답안이 없습니다.');

  // { 문항id: 화면에서 고른 자리(1~4) } 만 남긴다
  const answers: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isInteger(n) && n >= 1 && n <= 4) answers[k] = n;
  }

  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('qz_submit_attempt', {
    p_attempt: id,
    p_answers: answers,
  });

  if (error) return bad(error.message, 409);

  const result = data as { score: number; late: boolean; elapsed_sec: number };
  return ok(result);
}
