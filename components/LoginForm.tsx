'use client';
/** 채점용 이메일·비밀번호 로그인 + 깃허브 로그인 (공고 2.6.2항, 2.7.1항) */
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function onPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    if (error) {
      setMsg(`로그인하지 못했습니다: ${error.message}`);
      setBusy(false);
      return;
    }
    // 쿠키를 서버가 읽도록 통째로 다시 연다.
    window.location.href = '/';
  }

  async function onGithub() {
    setBusy(true);
    setMsg('');
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: 'github',
      // 인증 뒤 이 앱의 배포 주소로 돌아온다 (공고 2.6.2항)
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setMsg(`깃허브 로그인을 시작하지 못했습니다: ${error.message}`);
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h3>로그인</h3>
      <form onSubmit={onPassword}>
        <label htmlFor="login-email">이메일</label>
        <input
          id="login-email" data-testid="login-email" type="email"
          autoComplete="username" value={email}
          onChange={(e) => setEmail(e.target.value)} required
        />
        <label htmlFor="login-password">비밀번호</label>
        <input
          id="login-password" data-testid="login-password" type="password"
          autoComplete="current-password" value={password}
          onChange={(e) => setPassword(e.target.value)} required
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button data-testid="login-submit" type="submit" className="primary" disabled={busy}>
            로그인
          </button>
          <button data-testid="login-github" type="button" onClick={onGithub} disabled={busy}>
            깃허브로 로그인
          </button>
        </div>
      </form>
      {msg && <p className="err" style={{ marginBottom: 0 }}>{msg}</p>}
    </div>
  );
}
