/** 대회 개최 (공고 2.2절 1번·3번) */
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';
import { parseKstInput, MIN_CONTEST_MS, MAX_CONTEST_MS } from '@/lib/time';

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  // 공고 2.2절 1번: 출제자만
  if (profile.role !== 'setter') return bad('출제자만 대회를 열 수 있습니다. (공고 2.2절 1번)', 403);

  const body = await readJson(req);
  const title = str(body.title, 100).trim();
  if (!title) return bad('대회 이름을 적어야 합니다.');

  // 공고 2.6.10항: 시각 칸의 값은 한국 시각으로 읽는다
  const starts = parseKstInput(body.starts_at);
  const ends = parseKstInput(body.ends_at);
  if (!starts) return bad('시작 시각을 읽을 수 없습니다.');
  if (!ends) return bad('종료 시각을 읽을 수 없습니다.');

  // 공고 2.2절 3번: 시작 시각은 지금 이후
  if (starts.getTime() <= Date.now()) return bad('시작 시각은 지금 이후여야 합니다. (공고 2.2절 3번)');

  // 공고 2.2절 3번: 대회 길이 6분 이상 24시간 이하
  const span = ends.getTime() - starts.getTime();
  if (span < MIN_CONTEST_MS) return bad('대회 길이는 6분 이상이어야 합니다. (공고 2.2절 3번)');
  if (span > MAX_CONTEST_MS) return bad('대회 길이는 24시간 이하여야 합니다. (공고 2.2절 3번)');

  const sb = await supabaseServer();
  const { data, error } = await sb
    .from('qz_contests')
    .insert({
      setter_id: profile.user_id,
      title,
      starts_at: starts.toISOString(),
      ends_at: ends.toISOString(),
    })
    .select('id')
    .single();
  if (error) return bad(error.message);

  // 자료 행을 미리 만들어 둔다 (채점 프로그램이 문항보다 자료를 먼저 넣는다 — 2.6.10항)
  await sb.from('qz_sources').insert({ contest_id: data.id, body: '' });

  return ok({ id: data.id });
}
