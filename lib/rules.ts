/** 승인 4조건 — 공고 2.5절 3번
 *
 * 대상은 손으로 넣은 초안이든 AI가 만든 초안이든 모두 같다.
 * 화면·서버 라우트·DB 트리거 세 곳에서 같은 기준으로 막는다.
 * (여기와 db/schema.sql의 트리거가 어긋나지 않게 함께 고쳐야 한다)
 */

/** 공고 2.5절 3번에 적힌 최상급 표현 여섯 가지 */
export const SUPERLATIVES = ['가장', '최초', '최고', '제일', '최대', '최소'] as const;

/** 공백을 하나로 줄이고 앞뒤를 자른다. 근거 문장을 자료와 맞출 때 쓴다. */
export function normalizeWs(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function hasSuperlative(text: string): boolean {
  return SUPERLATIVES.some((w) => text.includes(w));
}

export type DraftLike = {
  body: string;
  choices: string[];
  criterion: string;
  evidence: string;
  evidence_source: string;
};

/**
 * 승인할 수 있는지 확인한다.
 * 돌려주는 값이 빈 배열이면 승인 가능, 아니면 어긴 까닭 목록이다.
 */
export function approvalProblems(q: DraftLike, sourceText: string): string[] {
  const problems: string[] = [];
  const body = q.body ?? '';
  const choices = Array.isArray(q.choices) ? q.choices : [];

  // 0. 기본 모양 — 4지선다
  if (!body.trim()) problems.push('본문이 비었습니다.');
  if (choices.length !== 4 || choices.some((c) => !String(c ?? '').trim())) {
    problems.push('선택지 4개를 모두 채워야 합니다.');
  }

  // 1. 최상급 표현이 있으면 판단 기준이 있어야 한다
  const whole = [body, ...choices].join(' ');
  if (hasSuperlative(whole) && !(q.criterion ?? '').trim()) {
    const found = SUPERLATIVES.filter((w) => whole.includes(w)).join(', ');
    problems.push(
      `최상급 표현(${found})이 있으므로 판단 기준을 적어야 합니다. ` +
        '무엇으로 잰 것인지, 언제 기준인지를 적습니다.',
    );
  }

  // 2. 근거 문장이 자료에 그대로 있어야 한다
  const evidence = normalizeWs(q.evidence ?? '');
  if (!evidence) {
    problems.push('근거 문장을 적어야 합니다.');
  } else {
    const source = normalizeWs(sourceText ?? '');
    if (!source) {
      problems.push('대회의 자료가 비어 있어 근거 문장을 맞춰 볼 수 없습니다.');
    } else if (!source.includes(evidence)) {
      problems.push('근거 문장이 자료에 그대로 들어 있지 않습니다.');
    }
  }

  // 3. 근거의 출처
  if (!(q.evidence_source ?? '').trim()) {
    problems.push('근거의 출처를 적어야 합니다.');
  }

  // 4. 선택지 4개가 서로 달라야 한다
  const trimmed = choices.map((c) => normalizeWs(String(c ?? '')));
  if (trimmed.length === 4 && new Set(trimmed).size !== 4) {
    problems.push('선택지 4개가 서로 달라야 합니다.');
  }

  return problems;
}
