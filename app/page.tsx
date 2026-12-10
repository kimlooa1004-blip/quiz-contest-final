import Link from 'next/link';
import { supabaseServer, currentUser, currentProfile } from '@/lib/supabase/server';
import { formatKst, phaseOf, PHASE_LABEL } from '@/lib/time';
import LoginForm from '@/components/LoginForm';
import LogoutButton from '@/components/LogoutButton';
import SetterPanel from '@/components/SetterPanel';

export const dynamic = 'force-dynamic';

type ContestRow = {
  id: string; setter_id: string; title: string; starts_at: string; ends_at: string;
};

export default async function Home() {
  const user = await currentUser();
  const profile = user ? await currentProfile() : null;
  const sb = await supabaseServer();

  // 공고 2.6.1항(12/04 보완): 시작 전·진행 중·끝난 대회를 모두, 한 화면에 보인다.
  // 쪽 나누기도 「더 보기」도 두지 않는다.
  const { data, error } = await sb
    .from('qz_contests')
    .select('id, setter_id, title, starts_at, ends_at')
    .order('starts_at', { ascending: false });

  // 오류 내용을 화면에 그대로 내보내지 않는다. 내부 구조나 키가 섞여 나갈 수 있어서다.
  // 자세한 내용은 서버 로그에만 남긴다.
  if (error) console.error('[첫 화면] 대회 목록을 읽지 못했습니다:', error);

  const contests = (data ?? []) as ContestRow[];
  const now = new Date();

  return (
    <main>
      <h1>퀴즈 대회</h1>
      <p className="muted">
        출제자가 대회를 열고, 응시자가 제한 시간 안에 문항을 풀고, 순위표로 겨룹니다.
      </p>

      {!user && <LoginForm />}

      {user && !profile && (
        /* 역할을 정하지 않았어도 로그인한 상태이므로 로그아웃을 둔다.
           역할은 한 번 정하면 바꿀 수 없으므로(공고 2.1절), 로그아웃이 없으면
           역할을 정하지 않고는 이 계정에서 빠져나갈 길이 없다. */
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span>
            역할을 아직 정하지 않았습니다. <Link href="/role">역할 고르러 가기</Link>
          </span>
          <LogoutButton />
        </div>
      )}

      {user && profile && (
        <div className="card row" style={{ justifyContent: 'space-between' }}>
          <span>
            <strong>{profile.display_name}</strong>{' '}
            <span className="pill">{profile.role === 'setter' ? '출제자' : '응시자'}</span>
          </span>
          <LogoutButton />
        </div>
      )}

      {profile?.role === 'setter' && (
        <>
          <SetterPanel />
          <p style={{ marginTop: -4 }}>
            <Link data-testid="contest-new" href="/contests/new">대회 개최 화면으로 가기</Link>
          </p>
        </>
      )}

      <h2>대회 목록</h2>
      {error && (
        <p className="err">대회 목록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>
      )}
      {contests.length === 0 && <p className="muted">아직 열린 대회가 없습니다.</p>}

      {contests.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>대회</th>
              <th style={{ width: 90 }}>상태</th>
              <th style={{ width: 150 }}>시작</th>
              <th style={{ width: 150 }}>종료</th>
            </tr>
          </thead>
          <tbody>
            {contests.map((c) => {
              const phase = phaseOf(c.starts_at, c.ends_at, now);
              return (
                <tr key={c.id}>
                  <td>
                    <Link data-testid="contest-link" href={`/contests/${c.id}`}>{c.title}</Link>
                  </td>
                  <td><span className={`pill ${phase}`}>{PHASE_LABEL[phase]}</span></td>
                  <td>{formatKst(c.starts_at)}</td>
                  <td>{formatKst(c.ends_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
