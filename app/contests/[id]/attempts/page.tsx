import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { formatKst, elapsedSec, LIMIT_SEC } from '@/lib/time';

export const dynamic = 'force-dynamic';

export default async function AttemptsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await currentProfile();
  if (!profile) redirect('/');

  const sb = await supabaseServer();
  const { data: c } = await sb
    .from('qz_contests').select('id, title, setter_id').eq('id', id).maybeSingle();
  if (!c) notFound();

  // 공고 2.2절 8번: 대회를 개최한 감독자만 응시 목록과 이탈 횟수를 본다
  if (c.setter_id !== profile.user_id) {
    return (
      <main>
        <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
        <h1>응시 목록</h1>
        <div className="card"><p className="err">이 대회의 출제자만 볼 수 있습니다.</p></div>
      </main>
    );
  }

  // RLS도 출제자를 통과시키지만, 응시자 표시 이름을 함께 읽어야 해서 서버에서 모은다.
  const admin = supabaseAdmin();
  const { data: attempts } = await admin
    .from('qz_attempts')
    .select('id, player_id, started_at, submitted_at, score, leave_count, late')
    .eq('contest_id', id)
    .order('started_at', { ascending: true });

  const ids = (attempts ?? []).map((a) => a.player_id as string);
  const { data: profiles } = ids.length
    ? await admin.from('qz_profiles').select('user_id, display_name').in('user_id', ids)
    : { data: [] as { user_id: string; display_name: string }[] };
  const nameOf = new Map((profiles ?? []).map((p) => [p.user_id, p.display_name]));

  return (
    <main>
      <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
      <h1>응시 목록 — {c.title}</h1>
      <p className="muted">
        화면을 벗어난 횟수는 점수에 영향을 주지 않습니다. 횟수가 많은 응시자는 앱 밖에서 따로
        상황을 확인하세요. (공고 2.2절 8번)
      </p>

      {(attempts ?? []).length === 0 && <p className="muted">아직 응시가 없습니다.</p>}

      {(attempts ?? []).length > 0 && (
        <table>
          <thead>
            <tr>
              <th>응시자</th>
              <th style={{ width: 150 }}>시작</th>
              <th style={{ width: 110 }}>상태</th>
              <th style={{ width: 70 }}>점수</th>
              <th style={{ width: 110 }}>걸린 시간(초)</th>
              <th style={{ width: 130 }}>화면 벗어난 횟수</th>
            </tr>
          </thead>
          <tbody>
            {(attempts ?? []).map((a) => {
              const submitted = Boolean(a.submitted_at);
              const sec = submitted
                ? elapsedSec(a.started_at as string, a.submitted_at as string) : null;
              const status = !submitted ? '미제출' : a.late ? '지각' : '제출';
              return (
                <tr key={a.id as string}>
                  <td>{nameOf.get(a.player_id as string) ?? '(이름 없음)'}</td>
                  <td>{formatKst(a.started_at as string)}</td>
                  <td className={a.late ? 'err' : submitted ? 'ok' : 'muted'}>{status}</td>
                  <td>{submitted ? (a.score ?? 0) : '-'}</td>
                  <td>{sec === null ? '-' : sec}{sec !== null && sec > LIMIT_SEC ? ' ⚠' : ''}</td>
                  <td data-testid="leave-count">{a.leave_count ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
