/** 초안 승인 (공고 2.5절 3번)
 *  네 조건을 여기서 한 번, DB 트리거에서 또 한 번 본다.
 *  라우트만 믿으면 PostgREST 직접 요청으로 뚫리기 때문이다. */
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';
import { approvalProblems } from '@/lib/rules';

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  if (profile.role !== 'setter') return bad('출제자만 승인할 수 있습니다.', 403);

  const body = await readJson(req);
  const questionId = str(body.question_id, 64);
  if (!questionId) return bad('문항을 찾을 수 없습니다.');

  const sb = await supabaseServer();

  // RLS: 그 대회 출제자만 읽힌다
  const { data: q, error: qErr } = await sb
    .from('qz_questions')
    .select('id, contest_id, body, choices, approved, criterion, evidence, evidence_source')
    .eq('id', questionId)
    .maybeSingle();
  if (qErr) return bad(qErr.message);
  if (!q) return bad('이 문항을 승인할 권한이 없습니다.', 403);
  if (q.approved) return bad('이미 승인한 문항입니다.');

  const { data: src } = await sb
    .from('qz_sources').select('body').eq('contest_id', q.contest_id).maybeSingle();

  const problems = approvalProblems(
    {
      body: q.body,
      choices: (q.choices ?? []) as string[],
      criterion: q.criterion ?? '',
      evidence: q.evidence ?? '',
      evidence_source: q.evidence_source ?? '',
    },
    src?.body ?? '',
  );
  if (problems.length > 0) return bad(problems.join(' '), 422);

  const { data: updated, error } = await sb
    .from('qz_questions')
    .update({ approved: true })
    .eq('id', questionId)
    .select('id');
  if (error) return bad(error.message);
  if (!updated || updated.length === 0) return bad('승인하지 못했습니다.', 403);
  return ok();
}
