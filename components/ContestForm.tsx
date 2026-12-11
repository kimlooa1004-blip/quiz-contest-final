"use client";
/** 대회 개최 칸 (공고 2.6.3항)
 *  채점 프로그램은 contest-starts / contest-ends 에 한국 시각을 넣는다.
 *  datetime-local 칸이므로 "2026-12-15T09:00" 모양이 들어온다. */
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ContestForm({
  onResult,
}: {
  onResult: (s: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    setBusy(true);
    onResult("");
    try {
      const res = await fetch("/api/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: String(fd.get("title") ?? ""),
          starts_at: String(fd.get("starts_at") ?? ""),
          ends_at: String(fd.get("ends_at") ?? ""),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onResult(`막힘: ${json.error ?? "대회를 열 수 없습니다."}`);
        return;
      }
      form.reset();
      router.push(`/contests/${json.id}`);
      router.refresh();
    } catch {
      onResult("막힘: 요청을 보내지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="contest-title">대회 이름</label>
      <input
        id="contest-title"
        data-testid="contest-title"
        name="title"
        type="text"
        required
        disabled={busy}
      />

      <label htmlFor="contest-starts">시작 시각 (한국 시각)</label>
      <input
        id="contest-starts"
        data-testid="contest-starts"
        name="starts_at"
        type="datetime-local"
        required
        disabled={busy}
      />

      <label htmlFor="contest-ends">종료 시각 (한국 시각)</label>
      <input
        id="contest-ends"
        data-testid="contest-ends"
        name="ends_at"
        type="datetime-local"
        required
        disabled={busy}
      />

      <p className="muted" style={{ marginTop: 8 }}>
        대회 길이는 6분 이상 24시간 이하여야 하고, 시작 시각은 지금 이후여야
        합니다.
      </p>
      <button
        data-testid="contest-save"
        type="submit"
        className="primary"
        disabled={busy}
      >
        저장
      </button>
    </form>
  );
}
