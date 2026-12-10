/** 역할 한 번 정하기 (공고 2.1절)
 *  이미 행이 있으면 기본 키 때문에 실패한다 → 역할을 바꿀 수 없다. */
import { supabaseServer, currentUser } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return bad('로그인이 필요합니다.', 401);

  const body = await readJson(req);
  const role = str(body.role, 10);
  const displayName = str(body.display_name, 40).trim();

  if (role !== 'setter' && role !== 'player') return bad('역할은 출제자 또는 응시자여야 합니다.');
  if (!displayName) return bad('표시 이름을 적어야 합니다.');

  const sb = await supabaseServer();

  // 이미 정했는지 먼저 본다 (공고 2.1절: 바꿀 수 없음)
  const { data: existing } = await sb
    .from('qz_profiles').select('role').eq('user_id', user.id).maybeSingle();
  if (existing) return bad('역할은 한 번 정하면 바꿀 수 없습니다. (공고 2.1절)', 409);

  const { error } = await sb
    .from('qz_profiles')
    .insert({ user_id: user.id, display_name: displayName, role });
  if (error) return bad(error.message);
  return ok();
}
