/** 응시 시작 (공고 2.2절 3번·4번·7번)
 *
 *  응시자는 qz_questions 를 직접 읽을 수 없으므로(정답 공개 전) secret 키로 읽어
 *  섞은 순서를 응시에 저장한다. 조건은 여기서 한 번, DB 트리거에서 또 한 번 본다. */
import { currentProfile, supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { bad, ok, readJson, str } from '@/lib/http';
import { shuffled, makeChoiceOrder } from '@/lib/shuffle';

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  // 공고 2.1절: 응시자만 응시한다
  if (profile.role !== 'player') return bad('응시자만 응시할 수 있습니다. (공고 2.1절)', 403);

  const body = await readJson(req);
  const contestId = str(body.contest_id, 64);
  if (!contestId) return bad('대회를 찾을 수 없습니다.');

  const sbUser = await supabaseServer();

  // 이미 응시한 적이 있는가 (공고 2.2절 4번)
  const { data: existing } = await sbUser
    .from('qz_attempts')
    .select('id, submitted_at')
    .eq('contest_id', contestId)
    .eq('player_id', profile.user_id)
    .maybeSingle();

  if (existing) {
    // 제출했으면 다시 응시할 수 없다
    if (existing.submitted_at) return bad('이미 냈습니다. 한 대회에 한 번만 응시할 수 있습니다.', 409);
    // 아직 안 냈으면 새 응시가 아니라 같은 응시를 이어 푼다
    return ok({ id: existing.id, continued: true });
  }

  const admin = supabaseAdmin();

  const { data: contest, error: cErr } = await admin
    .from('qz_contests')
    .select('id, setter_id, starts_at, ends_at')
    .eq('id', contestId)
    .maybeSingle();
  if (cErr) return bad(cErr.message);
  if (!contest) return bad('대회를 찾을 수 없습니다.', 404);

  // 공고 2.1절: 출제자는 자기 대회에 응시할 수 없다
  if (contest.setter_id === profile.user_id) {
    return bad('출제자는 자기가 만든 대회에 응시할 수 없습니다. (공고 2.1절)', 403);
  }

  // 공고 2.2절 3번: 시작~종료 시각 사이에만 응시를 시작할 수 있다
  const now = Date.now();
  if (now < new Date(contest.starts_at).getTime()) return bad('아직 시작하지 않은 대회입니다.', 409);
  if (now > new Date(contest.ends_at).getTime()) return bad('이미 끝난 대회입니다.', 409);

  // 공고 2.2절 3번: 승인 문항 5개 이상 20개 이하
  const { data: qs, error: qErr } = await admin
    .from('qz_questions')
    .select('id')
    .eq('contest_id', contestId)
    .eq('approved', true);
  if (qErr) return bad(qErr.message);
  const ids = (qs ?? []).map((q) => q.id as string);
  if (ids.length < 5 || ids.length > 20) {
    return bad(`승인한 문항이 5개 이상 20개 이하일 때만 응시할 수 있습니다. (지금 ${ids.length}개)`, 409);
  }

  // 공고 2.2절 7번: 응시자마다 문항 순서와 선택지 순서를 섞어 저장한다
  const order = shuffled(ids);
  const choiceOrder = makeChoiceOrder(order);

  const { data: created, error } = await admin
    .from('qz_attempts')
    .insert({
      contest_id: contestId,
      player_id: profile.user_id,
      question_order: order,
      choice_order: choiceOrder,
    })
    .select('id')
    .single();

  if (error) {
    // 유니크 제약에 걸렸다면 그 사이에 다른 요청이 응시를 만든 것이다 (공고 2.2절 4번)
    if (error.code === '23505') return bad('이미 응시를 시작했습니다.', 409);
    return bad(error.message);
  }
  return ok({ id: created.id, continued: false });
}
