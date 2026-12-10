'use client';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function LogoutButton() {
  async function onClick() {
    await supabaseBrowser().auth.signOut();
    window.location.href = '/';
  }
  return (
    <button data-testid="logout" type="button" onClick={onClick}>로그아웃</button>
  );
}
