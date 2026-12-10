/** 응시 화면을 벗어난 횟수 +1 (공고 2.2절 8번)
 *  앱은 이탈을 막지 않고 세기만 한다. 점수에 영향이 없다. */
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { bad, ok } from '@/lib/http';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = await currentUser();
  if (!user) return bad('로그인이 필요합니다.', 401);

  const sb = await supabaseServer();
  // RLS: 본인 또는 그 대회 출제자만 읽힌다
  const { data: attempt } = await sb
    .from('qz_attempts')
    .select('id, player_id, submitted_at, leave_count')
    .eq('id', id)
    .maybeSingle();

  if (!attempt) return bad('응시를 찾을 수 없습니다.', 404);
  if (attempt.player_id !== user.id) return bad('남의 응시입니다.', 403);
  if (attempt.submitted_at) return ok({ leave_count: attempt.leave_count });

  // UPDATE 권한은 leave_count 열에만 있다. 트리거가 1씩만 늘게 막는다.
  const next = (attempt.leave_count ?? 0) + 1;
  const { data, error } = await sb
    .from('qz_attempts')
    .update({ leave_count: next })
    .eq('id', id)
    .select('leave_count')
    .maybeSingle();

  if (error) return bad(error.message);
  return ok({ leave_count: data?.leave_count ?? next });
}
