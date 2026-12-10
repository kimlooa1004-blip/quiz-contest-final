/** 문항 초안 저장 (공고 2.2절 2번, 2.6.4항)
 *  손으로 넣든 AI가 만들든 모두 초안(approved=false)으로 들어간다. */
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  if (profile.role !== 'setter') return bad('출제자만 문항을 넣을 수 있습니다. (공고 2.2절 1번)', 403);

  const body = await readJson(req);
  const contestId = str(body.contest_id, 64);
  const text = str(body.body, 2000).trim();
  const rawChoices = Array.isArray(body.choices) ? body.choices : [];
  const choices = rawChoices.slice(0, 4).map((c) => str(c, 500).trim());
  const correct = Number(body.correct_choice);

  if (!contestId) return bad('대회를 찾을 수 없습니다.');
  if (!text) return bad('본문을 적어야 합니다.');
  if (choices.length !== 4 || choices.some((c) => !c)) return bad('선택지 4개를 모두 채워야 합니다.');
  if (!Number.isInteger(correct) || correct < 1 || correct > 4) {
    return bad('정답은 1~4 중 하나여야 합니다.');
  }

  const sb = await supabaseServer();
  // 남의 대회면 RLS가 막는다. 시작 시각이 지났으면 트리거가 막는다.
  const { data, error } = await sb
    .from('qz_questions')
    .insert({
      contest_id: contestId,
      body: text,
      choices,
      correct_choice: correct,
      criterion: str(body.criterion, 1000).trim(),
      evidence: str(body.evidence, 2000).trim(),
      evidence_source: str(body.evidence_source, 500).trim(),
      origin: 'manual',
    })
    .select('id')
    .single();

  if (error) return bad(error.message);
  return ok({ id: data.id });
}
