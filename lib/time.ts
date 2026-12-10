/** 시각 다루기 — 공고 2.6.10항, CLAUDE.md 7절
 *
 * 채점 프로그램은 contest-starts / contest-ends 에 한국 시각을 넣는다.
 *   - datetime-local 칸이면 "2026-12-15T09:00"   (시간대 없음)
 *   - 글 칸이면        "2026-12-15T09:00:00+09:00" (시간대 있음)
 *
 * 배포 서버(Vercel)는 UTC로 돈다. 시간대가 없는 값을 그냥 new Date()에 넣으면
 * UTC로 읽혀 9시간이 어긋난다. 그래서 시간대가 없으면 KST(+09:00)를 붙인다.
 */

export const KST_OFFSET = '+09:00';

/** 제한 시간 300초 (공고 2.2절 5번). 모든 응시자 공통. */
export const LIMIT_SEC = 300;

/** 대회 길이 범위 (공고 2.2절 3번) */
export const MIN_CONTEST_MS = 6 * 60 * 1000;
export const MAX_CONTEST_MS = 24 * 60 * 60 * 1000;

const HAS_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * 시각 칸에 들어온 글을 Date로 바꾼다.
 * 시간대가 붙어 있으면 그대로 믿고, 없으면 한국 시각으로 읽는다.
 * 읽을 수 없으면 null을 돌려준다. (예외를 던지지 않는다 — 호출한 쪽이 「막힘」을 보여야 하므로)
 */
export function parseKstInput(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  let text = s;
  if (!HAS_ZONE.test(text)) {
    // "2026-12-15T09:00" → "2026-12-15T09:00:00"
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) text = `${text}:00`;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)) return null;
    text = `${text}${KST_OFFSET}`;
  }

  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 화면에 한국 시각으로 보인다. 예: "2026-12-15 09:00" */
export function formatKst(value: string | Date | null | undefined): string {
  if (!value) return '-';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** datetime-local 칸의 기본값으로 쓸 한국 시각 글자 (예: "2026-12-15T09:00") */
export function toKstInputValue(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/** 걸린 시간(초). 소수점 아래는 버림 (공고 2.2절 6번) */
export function elapsedSec(startedAt: string | Date, submittedAt: string | Date): number {
  const a = typeof startedAt === 'string' ? new Date(startedAt) : startedAt;
  const b = typeof submittedAt === 'string' ? new Date(submittedAt) : submittedAt;
  return Math.floor((b.getTime() - a.getTime()) / 1000);
}

/** 정답 공개 시각 = 종료 시각 + 제한 시간 (공고 2.3절 1번) */
export function revealAt(endsAt: string | Date): Date {
  const d = typeof endsAt === 'string' ? new Date(endsAt) : endsAt;
  return new Date(d.getTime() + LIMIT_SEC * 1000);
}

export type ContestPhase = 'before' | 'running' | 'ended';

export function phaseOf(startsAt: string, endsAt: string, now: Date): ContestPhase {
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  const t = now.getTime();
  if (t < s) return 'before';
  if (t <= e) return 'running';
  return 'ended';
}

export const PHASE_LABEL: Record<ContestPhase, string> = {
  before: '시작 전',
  running: '진행 중',
  ended: '끝남',
};
