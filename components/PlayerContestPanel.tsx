'use client';
/** 응시자가 보는 대회 화면 부분 (공고 2.6.6항)
 *  start-attempt 는 '새 응시를 시작하는 단추'에만 붙인다.
 *  이미 시작한 응시를 이어 푸는 링크에는 붙이지 않는다. */
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Result from '@/components/Result';
import type { ContestPhase } from '@/lib/time';

export default function PlayerContestPanel({
  contestId, phase, attemptId, submitted, approvedCount,
}: {
  contestId: string;
  phase: ContestPhase;
  attemptId: string | null;
  submitted: boolean;
  approvedCount: number;
}) {
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const countOk = approvedCount >= 5 && approvedCount <= 20;
  // 공고 2.2절 3번: 진행 중이고 승인 문항이 5~20개일 때만 새 응시를 시작할 수 있다
  const canStart = phase === 'running' && countOk && !attemptId;

  async function onStart() {
    setBusy(true);
    setResult('');
    try {
      const res = await fetch('/api/attempts/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contest_id: contestId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setResult(`막힘: ${json.error ?? '응시를 시작할 수 없습니다.'}`);
        return;
      }
      router.push(`/contests/${contestId}/attempt`);
    } catch {
      setResult('막힘: 요청을 보내지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h3>응시</h3>

      {submitted && (
        <p className="muted">
          이미 제출했습니다. 한 대회에 한 번만 응시할 수 있습니다. (공고 2.2절 4번)
        </p>
      )}

      {!submitted && attemptId && (
        <p>
          풀던 응시가 있습니다.{' '}
          <Link href={`/contests/${contestId}/attempt`}>응시 이어 풀기</Link>
        </p>
      )}

      {canStart && (
        <>
          <p className="muted">
            응시를 시작하면 제한 시간 300초가 흐릅니다. 문항 {approvedCount}개가 나옵니다.
          </p>
          <button data-testid="start-attempt" type="button" className="primary"
                  onClick={onStart} disabled={busy}>
            응시 시작
          </button>
        </>
      )}

      {!attemptId && !canStart && (
        <p className="muted">
          {phase === 'before' && '아직 시작하지 않은 대회입니다.'}
          {phase === 'ended' && '이미 끝난 대회입니다.'}
          {phase === 'running' && !countOk &&
            `승인한 문항이 5개 이상 20개 이하일 때만 응시할 수 있습니다. (지금 ${approvedCount}개)`}
        </p>
      )}

      <p style={{ marginTop: 12 }}>
        <Link data-testid="my-answers-link" href={`/contests/${contestId}/me`}>내 답안 보기</Link>
      </p>

      <Result text={result} />
    </div>
  );
}
