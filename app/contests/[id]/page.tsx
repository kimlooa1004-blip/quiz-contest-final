import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { formatKst, phaseOf, PHASE_LABEL, revealAt } from '@/lib/time';
import SetterContestPanel, { type QuestionRow } from '@/components/SetterContestPanel';
import PlayerContestPanel from '@/components/PlayerContestPanel';
import LeaderboardTable, { type LbRow } from '@/components/LeaderboardTable';

export const dynamic = 'force-dynamic';

type Contest = {
  id: string; setter_id: string; title: string; starts_at: string; ends_at: string;
};

export default async function ContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const profile = await currentProfile();

  // 공고 2.1절: 외부인도 대회 화면을 본다
  const { data: c } = await sb
    .from('qz_contests')
    .select('id, setter_id, title, starts_at, ends_at')
    .eq('id', id)
    .maybeSingle();
  if (!c) notFound();
  const contest = c as Contest;

  const now = new Date();
  const phase = phaseOf(contest.starts_at, contest.ends_at, now);
  const isSetter = profile?.role === 'setter' && profile.user_id === contest.setter_id;
  const locked = now.getTime() >= new Date(contest.starts_at).getTime();

  // 순위표는 뷰에서 읽는다. 외부인에게도 열려 있다 (공고 2.3절 4번).
  const { data: lb } = await sb
    .from('qz_leaderboard')
    .select('rank, display_name, score, elapsed_sec')
    .eq('contest_id', id)
    .order('rank', { ascending: true });

  // 출제자만 보는 것들. 정답(correct_choice)은 열 권한이 없어 사용자 토큰으로는 못 읽으므로,
  // 출제자임을 확인한 뒤 서버에서 secret 키로 읽어 내려보낸다 (강의 7장 방식).
  let sourceText = '';
  let questions: QuestionRow[] = [];
  if (isSetter) {
    const admin = supabaseAdmin();
    const [{ data: src }, { data: qs }] = await Promise.all([
      admin.from('qz_sources').select('body').eq('contest_id', id).maybeSingle(),
      admin
        .from('qz_questions')
        .select('id, body, choices, correct_choice, approved, criterion, evidence, evidence_source, origin, created_at')
        .eq('contest_id', id)
        .order('created_at', { ascending: true }),
    ]);
    sourceText = src?.body ?? '';
    questions = (qs ?? []) as QuestionRow[];
  }

  // 응시자가 이 대회에 이미 응시했는지
  type AttemptLite = { id: string; submitted_at: string | null };
  let attempt: AttemptLite | null = null;
  let approvedCount = 0;
  if (profile?.role === 'player') {
    const [attemptRes, countRes] = await Promise.all([
      sb.from('qz_attempts').select('id, submitted_at')
        .eq('contest_id', id).eq('player_id', profile.user_id).maybeSingle(),
      supabaseAdmin().from('qz_questions')
        .select('id', { count: 'exact', head: true })
        .eq('contest_id', id).eq('approved', true),
    ]);
    attempt = (attemptRes.data as AttemptLite | null) ?? null;
    approvedCount = countRes.count ?? 0;
  }

  return (
    <main>
      <p><Link href="/">← 대회 목록</Link></p>
      <h1>{contest.title}</h1>
      <p className="row muted">
        <span className={`pill ${phase}`}>{PHASE_LABEL[phase]}</span>
        <span>시작 {formatKst(contest.starts_at)}</span>
        <span>종료 {formatKst(contest.ends_at)}</span>
        <span>정답 공개 {formatKst(revealAt(contest.ends_at))}</span>
      </p>

      {isSetter && (
        <SetterContestPanel
          contestId={contest.id}
          initialSource={sourceText}
          questions={questions}
          locked={locked}
        />
      )}

      {profile?.role === 'player' && (
        <PlayerContestPanel
          contestId={contest.id}
          phase={phase}
          attemptId={attempt?.id ?? null}
          submitted={Boolean(attempt?.submitted_at)}
          approvedCount={approvedCount}
        />
      )}

      {!profile && (
        <div className="card">
          <p className="muted">
            로그인하지 않아도 대회 정보와 순위표를 볼 수 있습니다.
            응시하려면 <Link href="/">첫 화면</Link>에서 로그인하세요.
          </p>
        </div>
      )}

      <h2>순위표</h2>
      <LeaderboardTable rows={(lb ?? []) as LbRow[]} />
      <p>
        <Link data-testid="leaderboard-link" href={`/contests/${contest.id}/leaderboard`}>
          순위표 화면으로 가기
        </Link>
      </p>
    </main>
  );
}
