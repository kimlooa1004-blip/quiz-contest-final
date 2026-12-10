'use client';
import { useState } from 'react';

export default function RolePicker({ defaultName }: { defaultName: string }) {
  const [name, setName] = useState(defaultName);
  const [role, setRole] = useState<'setter' | 'player'>('player');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const res = await fetch('/api/role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ display_name: name, role }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(`막힘: ${json.error ?? '역할을 정하지 못했습니다.'}`);
      setBusy(false);
      return;
    }
    window.location.href = '/';
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <label htmlFor="display-name">표시 이름</label>
      <input
        id="display-name" type="text" value={name} maxLength={40}
        onChange={(e) => setName(e.target.value)} required
      />
      <label htmlFor="role">역할</label>
      <select id="role" value={role} onChange={(e) => setRole(e.target.value as 'setter' | 'player')}>
        <option value="player">응시자 — 대회에 응시합니다</option>
        <option value="setter">출제자 — 대회를 열고 문항을 냅니다</option>
      </select>
      <div style={{ marginTop: 14 }}>
        <button type="submit" className="primary" disabled={busy}>이 역할로 정하기</button>
      </div>
      {msg && <p className="err">{msg}</p>}
    </form>
  );
}
