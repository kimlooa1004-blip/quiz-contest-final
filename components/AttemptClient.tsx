'use client';
/** 응시 화면 (공고 2.2절, 2.6.6항)
 *
 *  12/04 보완 두 가지를 반드시 지킨다.
 *   1. 그 응시의 문항 '전체'를 한 화면에 보인다. 1문항씩 나눠 넘기지 않는다.
 *   2. 제한 시간이 지난 뒤 다시 들어와도 문항과 선택지가 남아 있어야 하고,
 *      submit-answers 로 낼 수 있어야 한다. (채점 프로그램은 300초 + 15초쯤에 낸다)
 *      → 시간이 지났다고 화면을 막거나 단추를 끄면 안 된다. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Result from '@/components/Result';
import { LIMIT_SEC } from '@/lib/time';

export type ShownQuestion = { id: string; body: string; choices: string[] };

export default function AttemptClient({
  attemptId, contestId, startedAt, serverNow, submittedAt, score, late,
  initialLeaveCount, questions,
}: {
  attemptId: string;
  contestId: string;
  startedAt: string;
  serverNow: string;
  submittedAt: string | null;
  score: number | null;
  late: boolean;
  initialLeaveCount: number;
  questions: ShownQuestion[];
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [leaveCount, setLeaveCount] = useState(initialLeaveCount);
  const [done, setDone] = useState(Boolean(submittedAt));
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const [result, setResult] = useState(() => {
    if (!submittedAt) return '';
    return late
      ? `지각: 제한 시간이 지난 뒤에 낸 답안입니다. 접수했지만 0점입니다. (점수 ${score ?? 0})`
      : `제출: 답안을 접수했습니다. 점수 ${score ?? 0}점.`;
  });

  // 남은 시간은 서버가 알려 준 시각을 기준으로 센다. 브라우저 시계를 믿지 않는다.
  // (채점은 어차피 서버가 다시 재므로, 이 숫자는 응시자에게 보여 주는 용도다.)
  const skewRef = useRef(Date.now() - new Date(serverNow).getTime());
  const deadline = new Date(startedAt).getTime() + LIMIT_SEC * 1000;
  const [left, setLeft] = useState(() =>
    Math.max(0, Math.ceil((deadline - (Date.now() - skewRef.current)) / 1000)),
  );

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => {
      setLeft(Math.max(0, Math.ceil((deadline - (Date.now() - skewRef.current)) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [deadline, done]);

  // 공고 2.2절 8번: 응시 화면을 벗어난 횟수를 센다. 막지 않는다.
  const bumpLeave = useCallback(async () => {
    if (done) return;
    try {
      const res = await fetch(`/api/attempts/${attemptId}/leave`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && typeof json.leave_count === 'number') setLeaveCount(json.leave_count);
    } catch {
      // 세는 데 실패해도 응시는 이어 간다
    }
  }, [attemptId, done]);

  useEffect(() => {
    if (done) return;
    const onVisibility = () => { if (document.visibilityState === 'hidden') void bumpLeave(); };
    const onBlur = () => { void bumpLeave(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
    };
  }, [bumpLeave, done]);

  async function onSubmit() {
    setBusy(true);
    try {
      const res = await fetch(`/api/attempts/${attemptId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResult(`막힘: ${json.error ?? '제출하지 못했습니다.'}`);
        return;
      }
      setDone(true);
      setResult(
        json.late
          ? `지각: 제한 시간이 지난 뒤에 낸 답안입니다. 접수했지만 0점입니다. (${json.elapsed_sec}초 걸림)`
          : `제출: 답안을 접수했습니다. 점수 ${json.score}점, ${json.elapsed_sec}초 걸림.`,
      );
      router.refresh();
    } catch {
      setResult('막힘: 요청을 보내지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  const overtime = left <= 0;
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');

  return (
    <>
      <div className="card row" style={{ justifyContent: 'space-between' }}>
        <span>
          {done ? (
            <strong>제출을 마쳤습니다.</strong>
          ) : overtime ? (
            <strong className="err">제한 시간이 지났습니다. 지금 내면 지각으로 접수됩니다.</strong>
          ) : (
            <>남은 시간 <strong>{mm}:{ss}</strong></>
          )}
        </span>
        <span className="muted">
          응시 화면을 {leaveCount}번 벗어났습니다. 이 횟수는 출제자에게 보입니다.
        </span>
      </div>

      {/* 공고 2.6.6항(12/04 보완): 문항 전체를 한 화면에 */}
      {questions.map((q, qi) => (
        <div className="card" data-testid="attempt-question" key={q.id}>
          <p style={{ fontWeight: 600, marginTop: 0 }}>{qi + 1}. {q.body}</p>
          {/* answer-choice 는 그 문항의 attempt-question 요소 안에 둔다 */}
          {q.choices.map((text, ci) => {
            const pos = ci + 1;
            const checked = answers[q.id] === pos;
            return (
              <label className="choice" data-testid="answer-choice" key={pos}>
                <input
                  type="radio" name={`q-${q.id}`} value={pos} checked={checked} disabled={done}
                  onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: pos }))}
                />
                <span>{pos}. {text}</span>
              </label>
            );
          })}
        </div>
      ))}

      <div className="card">
        {/* 시간이 지나도 끄지 않는다. 지각으로 접수되어야 하기 때문이다. */}
        <button
          data-testid="submit-answers" type="button" className="primary"
          onClick={onSubmit} disabled={busy || done}
        >
          답안 제출
        </button>
        {done && (
          <p style={{ marginBottom: 0 }}>
            <a href={`/contests/${contestId}/me`}>내 답안 보기</a>
          </p>
        )}
        <Result text={result} />
      </div>
    </>
  );
}
