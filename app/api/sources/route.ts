/** 대회의 자료 저장 (공고 2.5절 1번·4번, 2.6.4항 source-text / source-save) */
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  if (profile.role !== 'setter') return bad('출제자만 자료를 저장할 수 있습니다.', 403);

  const body = await readJson(req);
  const contestId = str(body.contest_id, 64);
  const text = str(body.text, 100000);
  if (!contestId) return bad('대회를 찾을 수 없습니다.');

  const sb = await supabaseServer();
  // RLS가 '그 대회의 출제자'만 통과시킨다. 남의 대회면 0행이 바뀐다.
  const { data, error } = await sb
    .from('qz_sources')
    .upsert({ contest_id: contestId, body: text, updated_at: new Date().toISOString() },
            { onConflict: 'contest_id' })
    .select('contest_id');
  if (error) return bad(error.message);
  if (!data || data.length === 0) return bad('이 대회의 자료를 저장할 권한이 없습니다.', 403);
  return ok();
}
