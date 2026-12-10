import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import AttemptClient, { type ShownQuestion } from '@/components/AttemptClient';

export const dynamic = 'force-dynamic';

export default async function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await currentProfile();
  if (!profile) redirect('/');

  const sb = await supabaseServer();
  const admin = supabaseAdmin();

  // question_order / choice_order 에는 클라이언트 SELECT 권한을 주지 않았으므로
  // secret 키로 읽는다. player_id 를 본인으로 못 박아 남의 응시를 열 수 없게 한다.
  const { data: a } = await admin
    .from('qz_attempts')
    .select('id, contest_id, player_id, started_at, submitted_at, score, leave_count, late, question_order, choice_order')
    .eq('contest_id', id)
    .eq('player_id', profile.user_id)
    .maybeSingle();

  // 공고 2.2절 4번: 응시 화면에 다시 들어오면 같은 응시를 이어 푼다.
  // 응시를 시작한 적이 없으면 대회 화면으로 보낸다(새 응시를 여기서 만들지 않는다).
  if (!a) redirect(`/contests/${id}`);

  const { data: c } = await sb
    .from('qz_contests').select('id, title, ends_at').eq('id', id).maybeSingle();
  if (!c) notFound();

  // 응시자는 qz_questions 를 직접 읽을 수 없다(정답 공개 전). 본인 확인 뒤 서버에서 읽는다.
  // correct_choice 는 select 에 넣지 않는다 — 브라우저로 내려갈 일이 없게 한다.
  const { data: rows } = await admin
    .from('qz_questions')
    .select('id, body, choices')
    .eq('contest_id', id)
    .eq('approved', true);

  const byId = new Map((rows ?? []).map((q) => [q.id as string, q as { id: string; body: string; choices: string[] }]));
  const order = (a.question_order ?? []) as string[];
  const choiceOrder = (a.choice_order ?? {}) as Record<string, number[]>;

  // 공고 2.2절 7번: 응시에 저장해 둔 순서 그대로 보인다 (새로고침해도 같은 순서)
  const questions: ShownQuestion[] = order
    .map((qid) => {
      const q = byId.get(qid);
      if (!q) return null;
      const ord = choiceOrder[qid] ?? [1, 2, 3, 4];
      return {
        id: qid,
        body: q.body,
        // ord[i] = 화면 i+1번째 자리에 올 '섞기 전 번호'
        choices: ord.map((orig) => q.choices[orig - 1] ?? ''),
      };
    })
    .filter((q): q is ShownQuestion => q !== null);

  return (
    <main>
      <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
      <h1>{c.title}</h1>
      <AttemptClient
        attemptId={a.id}
        contestId={id}
        startedAt={a.started_at as string}
        serverNow={new Date().toISOString()}
        submittedAt={(a.submitted_at as string | null) ?? null}
        score={(a.score as number | null) ?? null}
        late={Boolean(a.late)}
        initialLeaveCount={(a.leave_count as number) ?? 0}
        questions={questions}
      />
    </main>
  );
}
