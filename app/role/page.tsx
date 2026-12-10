import { redirect } from 'next/navigation';
import { currentUser, currentProfile } from '@/lib/supabase/server';
import RolePicker from '@/components/RolePicker';

export const dynamic = 'force-dynamic';

export default async function RolePage() {
  const user = await currentUser();
  if (!user) redirect('/');
  const profile = await currentProfile();
  // 공고 2.1절: 역할은 처음 정한 뒤에는 바꿀 수 없다. 이미 있으면 다시 고르지 못한다.
  if (profile) redirect('/');

  const suggested =
    (user.user_metadata?.user_name as string | undefined) ??
    (user.user_metadata?.full_name as string | undefined) ??
    (user.email ? user.email.split('@')[0] : '참가자');

  return (
    <main>
      <h1>역할 고르기</h1>
      <p className="muted">
        역할은 <strong>한 번만</strong> 정할 수 있고 나중에 바꿀 수 없습니다. (공고 2.1절)
      </p>
      <RolePicker defaultName={suggested} />
    </main>
  );
}
