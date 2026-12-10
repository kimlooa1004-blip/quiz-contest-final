import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import LeaderboardTable, { type LbRow } from '@/components/LeaderboardTable';

export const dynamic = 'force-dynamic';

export default async function LeaderboardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();

  const { data: c } = await sb.from('qz_contests').select('id, title').eq('id', id).maybeSingle();
  if (!c) notFound();

  // 공고 2.3절 4번: 외부인도 순위표를 볼 수 있어야 한다.
  // 뷰가 지각·미제출을 빼고 이메일을 내보내지 않는다.
  const { data } = await sb
    .from('qz_leaderboard')
    .select('rank, display_name, score, elapsed_sec')
    .eq('contest_id', id)
    .order('rank', { ascending: true });

  return (
    <main>
      <p><Link href={`/contests/${id}`}>← 대회 화면</Link></p>
      <h1>순위표 — {c.title}</h1>
      <p className="muted">제한 시간 안에 제출한 응시만 나옵니다. 지각 제출과 미제출은 빠집니다.</p>
      <LeaderboardTable rows={(data ?? []) as LbRow[]} />
    </main>
  );
}
