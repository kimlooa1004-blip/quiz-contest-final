import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { formatKst, revealAt, elapsedSec } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function MyAnswersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await currentProfile();
  if (!profile) redirect('/');

  const sb = await supabaseServer();
  const { data: c } = await sb
    .from('qz_contests').select('id, title, ends_at').eq('id', id).maybeSingle();
  if (!c) notFound();

  // question_order 에는 클라이언트 SELECT 권한이 없다. 본인 것만 secret 키로 읽는다.
  const admin = supabaseAdmin();
  const { data: a } = await admin
    .from('qz_attempts')
    .select('id, started_at, submitted_at, score, late, question_order, choice_order')
    .eq('contest_id', id).eq('player_id', profile.user_id).maybeSingle();

  const reveal = revealAt(c.ends_at as string);
  // 공고 2.3절 1번: 정답 공개 시각 = 종료 시각 + 제한 시간
  const revealed = Date.now() >= reveal.getTime();

  if (!a) {
    return (
      <main>
        <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
        <h1>내 답안</h1>
        <div className="card" data-testid="my-answers">
          <p className="muted">이 대회에 응시한 기록이 없습니다.</p>
        </div>
      </main>
    );
  }

  // 응시자는 qz_questions 를 공개 시각 전에 직접 읽을 수 없다. 본인 확인 뒤 서버에서 읽는다.
  // 정답은 공개 시각이 지났을 때만 가져온다 — 공개 전에는 브라우저로 내려갈 일이 아예 없다.
  const [{ data: qs }, { data: rs }] = await Promise.all([
    admin
      .from('qz_questions')
      .select(revealed ? 'id, body, choices, correct_choice' : 'id, body, choices')
      .eq('contest_id', id).eq('approved', true),
    sb.from('qz_responses').select('question_id, choice').eq('attempt_id', a.id),
  ]);

  type Q = { id: string; body: string; choices: string[]; correct_choice?: number };
  const byId = new Map(((qs ?? []) as unknown as Q[]).map((q) => [q.id, q]));
  const myChoice = new Map(
    ((rs ?? []) as { question_id: string; choice: number }[]).map((r) => [r.question_id, r.choice]),
  );
  const order = (a.question_order ?? []) as string[];

  /** 응시자가 화면에서 본 자리(1~4)로 되돌린다.
   *
   *  qz_responses.choice 에는 섞기 전 번호가 들어간다(공고 2.7.3항). 그 번호를 그대로
   *  보이면 응시 화면에서 4번 자리였던 선택지가 여기서는 1번으로 나와 어긋난다.
   *  choice_order[문항id] 는 '화면 n번째 자리에 올 섞기 전 번호'의 배열이므로,
   *  그 안에서 섞기 전 번호를 찾으면 응시자가 본 자리가 나온다. */
  const choiceOrder = (a.choice_order ?? {}) as Record<string, number[]>;
  function shownPos(qid: string, originalChoice: number): number | null {
    const row = choiceOrder[qid];
    if (!Array.isArray(row)) return null;
    const i = row.indexOf(originalChoice);
    return i >= 0 ? i + 1 : null;
  }

  const submitted = Boolean(a.submitted_at);
  const elapsed = submitted ? elapsedSec(a.started_at as string, a.submitted_at as string) : null;

  return (
    <main>
      <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
      <h1>내 답안 — {c.title}</h1>

      <div className="card" data-testid="my-answers">
        {!submitted && <p className="err">아직 제출하지 않았습니다.</p>}

        {/* 공고 2.3절 2번: 제출한 뒤 자기 점수는 바로 본다 */}
        <p>
          점수 <strong data-testid="my-score">{submitted ? (a.score ?? 0) : 0}</strong>
          {submitted && <span className="muted"> · {elapsed}초 걸림</span>}
          {submitted && a.late ? <span className="err"> · 지각 제출이라 0점입니다</span> : null}
        </p>

        {!revealed && (
          <p className="muted">
            문항별 채점 결과는 {formatKst(reveal)}에 공개됩니다. (공고 2.3절 1번·2번)
          </p>
        )}

        <table>
          <thead>
            <tr>
              <th style={{ width: 40 }}>#</th>
              <th>문항</th>
              <th style={{ width: 200 }}>내가 고른 선택지</th>
              {revealed && <th style={{ width: 200 }}>정답 선택지</th>}
            </tr>
          </thead>
          <tbody>
            {order.map((qid, i) => {
              const q = byId.get(qid);
              if (!q) return null;
              const mine = myChoice.get(qid);
              return (
                /* 공고 2.6.7항: 공개 시각 전에는 이 행 안에 정답·정오를 뜻하는 글을 두지 않는다 */
                <tr data-testid="my-answer-row" key={qid}>
                  <td>{i + 1}</td>
                  <td>{q.body}</td>
                  <td data-testid="my-choice">
                    {mine
                      ? `${shownPos(qid, mine) ?? mine}. ${q.choices[mine - 1] ?? ''}`
                      : '고르지 않음'}
                  </td>
                  {revealed && (
                    <td data-testid="correct-choice">
                      {q.correct_choice
                        ? `${shownPos(qid, q.correct_choice) ?? q.correct_choice}. ` +
                          `${q.choices[q.correct_choice - 1] ?? ''}`
                        : '-'}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
