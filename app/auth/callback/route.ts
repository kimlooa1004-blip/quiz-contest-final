/** 깃허브 로그인 뒤 돌아오는 자리 (공고 2.6.2항)
 *  인증 코드를 세션으로 바꾸고, 역할이 없으면 역할 고르기 화면으로 보낸다. */
import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const origin = url.origin;

  if (!code) return NextResponse.redirect(`${origin}/?login=failed`);

  const sb = await supabaseServer();
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${origin}/?login=failed`);

  const { data } = await sb.auth.getUser();
  if (!data.user) return NextResponse.redirect(`${origin}/?login=failed`);

  const { data: profile } = await sb
    .from('qz_profiles').select('user_id').eq('user_id', data.user.id).maybeSingle();

  return NextResponse.redirect(profile ? `${origin}/` : `${origin}/role`);
}
