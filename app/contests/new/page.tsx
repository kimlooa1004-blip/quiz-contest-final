import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentProfile } from '@/lib/supabase/server';
import SetterPanel from '@/components/SetterPanel';

export const dynamic = 'force-dynamic';

export default async function NewContestPage() {
  const profile = await currentProfile();
  // 공고 2.2절 1번: 출제자만 대회를 연다. 응시자·외부인에게는 칸을 보이지 않는다(공고 2.4절).
  if (!profile) redirect('/');
  if (profile.role !== 'setter') {
    return (
      <main>
        <p><Link href="/">← 대회 목록</Link></p>
        <h1>대회 개최</h1>
        <div className="card">
          <p className="err">출제자만 대회를 열 수 있습니다. (공고 2.2절 1번)</p>
        </div>
      </main>
    );
  }
  return (
    <main>
      <p><Link href="/">← 대회 목록</Link></p>
      <h1>대회 개최</h1>
      <SetterPanel />
    </main>
  );
}
