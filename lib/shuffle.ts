/** 섞기 — 공고 2.2절 7번
 *
 * 응시자마다 문항 순서와 문항별 선택지 순서를 섞는다.
 * 섞은 결과는 응시에 저장한다. 새로고침하거나 다시 들어와도
 * 같은 순서를 보여야 하기 때문이다 (공고 2.2절 4번).
 */
import { randomInt } from 'node:crypto';

/** 피셔-예이츠. Math.random 대신 crypto를 써서 순서를 짐작할 수 없게 한다. */
export function shuffled<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 선택지 순서: 화면 n번째 자리에 올 '섞기 전 번호'(1~4)의 배열 */
export type ChoiceOrder = Record<string, number[]>;

export function makeChoiceOrder(questionIds: readonly string[]): ChoiceOrder {
  const out: ChoiceOrder = {};
  for (const id of questionIds) out[id] = shuffled([1, 2, 3, 4]);
  return out;
}

/**
 * 화면에서 고른 자리(1~4)를 섞기 전 번호로 되돌린다.
 * qz_responses.choice 에는 섞기 전 번호를 넣어야 한다 (공고 2.7.3항).
 */
export function toOriginalChoice(order: number[] | undefined, shownPos: number): number | null {
  if (!order || order.length !== 4) return null;
  if (!Number.isInteger(shownPos) || shownPos < 1 || shownPos > 4) return null;
  return order[shownPos - 1] ?? null;
}
