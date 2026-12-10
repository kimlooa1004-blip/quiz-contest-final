# 설계 — 공정한 온라인 퀴즈 대회 웹 앱

작성: 2026-12-10 · 선행 문서: `docs/PRD.md`

## 1. 전체 구조

```
브라우저
  │  (publishable 키로 Supabase Auth 로그인만 직접 호출)
  │
  ├─→ Next.js 서버 라우트 / 서버 컴포넌트  ── 강의 7장 방식
  │      역할·소유권·시각을 다시 검사하고 필요한 열만 골라 내려보냄
  │      secret 키는 여기에만 있음
  │
  └─→ Supabase PostgREST (직접 요청도 가능하다고 가정) ── 강의 8장 방식
         RLS 정책 + 테이블·열 권한 + 트리거가 막음
```

**두 방식을 함께 쓰는 이유**: publishable 키가 제출물(공고 4.1절 3번)이므로 채점자는
브라우저를 거치지 않고 PostgREST에 직접 요청할 수 있다. 화면에서 단추를 숨기는 것만으로는
공고 3.1.1항의 허점 점검을 통과할 수 없다.

**어느 쪽에서 막는가**

| 규칙 | 화면 | 서버 라우트 | DB |
|---|---|---|---|
| 역할 변경 금지 | 화면 없음 | 라우트 없음 | UPDATE 권한 미부여 |
| 정답 공개 전 비공개 | 안 보임 | 시각 검사 | `correct_choice` 열 권한 미부여 |
| 승인 4조건 | 단추 비활성 | 검사 | 트리거 |
| 한 대회 1회 응시 | 단추 바뀜 | 검사 | `unique(contest_id, player_id)` |
| 점수 조작 금지 | 화면 없음 | 서버가 계산 | `score` UPDATE 권한 미부여 |
| 답안 수정 금지 | 화면 없음 | 검사 | UPDATE/DELETE 권한 미부여 |
| 시작 뒤 문항 수정 금지 | 칸 숨김 | 검사 | RLS `now() < starts_at` + 트리거 |

## 2. DB 설계

### 2.1 ER 다이어그램

```mermaid
erDiagram
    auth_users ||--o| qz_profiles : "1:1"
    auth_users ||--o{ qz_contests : "출제자가 개최"
    auth_users ||--o{ qz_attempts : "응시자가 응시"
    qz_contests ||--|| qz_sources : "자료 1개"
    qz_contests ||--o{ qz_questions : "문항 N개"
    qz_contests ||--o{ qz_attempts : "응시 N개"
    qz_attempts ||--o{ qz_responses : "답안 N개"
    qz_questions ||--o{ qz_responses : "문항별 답안"

    auth_users {
        uuid id PK
        text email
    }
    qz_profiles {
        uuid user_id PK_FK
        text display_name
        text role "setter | player"
    }
    qz_contests {
        uuid id PK
        uuid setter_id FK
        text title
        timestamptz starts_at
        timestamptz ends_at
    }
    qz_sources {
        uuid contest_id PK_FK
        text body "출제자가 붙여 넣은 자료"
    }
    qz_questions {
        uuid id PK
        uuid contest_id FK
        text body
        text_array choices "4개"
        int correct_choice "1~4, 섞기 전 번호"
        bool approved
        text criterion "판단 기준"
        text evidence "근거 문장"
        text evidence_source "근거의 출처"
        text origin "manual | ai"
    }
    qz_attempts {
        uuid id PK
        uuid contest_id FK
        uuid player_id FK
        timestamptz started_at
        timestamptz submitted_at
        int score
        bool late "생성 열"
        int leave_count
        uuid_array question_order "이 응시의 문항 순서"
        jsonb choice_order "문항별 선택지 순서"
    }
    qz_responses {
        uuid attempt_id PK_FK
        uuid question_id PK_FK
        int choice "1~4, 섞기 전 번호"
    }
```

### 2.2 공고 2.7.3항에서 바꾼 것

공고 2.7.2항이 허용한 범위에서 아래를 더했다. `README.md`에도 같은 내용을 적는다.

| 테이블 | 더한 열 | 왜 |
|---|---|---|
| `qz_profiles` | `created_at` | 생성 시각 기록 |
| `qz_contests` | `created_at` | 생성 시각 기록 |
| `qz_questions` | `criterion`, `evidence`, `evidence_source` | 공고 2.5절 4번이 DB 저장을 요구 |
| `qz_questions` | `origin` | 손 입력인지 AI 초안인지 구분 |
| `qz_attempts` | `late` | 지각 여부. 생성 열이라 조작할 수 없음 |
| `qz_attempts` | `leave_count` | 공고 2.2절 8번 이탈 횟수 |
| `qz_attempts` | `question_order`, `choice_order` | 공고 2.2절 7번 섞기. 이어 풀 때 같은 순서를 보여야 하므로 저장 |

**새로 더한 테이블**

| 테이블 | 왜 |
|---|---|
| `qz_sources` | 대회의 자료(공고 2.5절 4번). `qz_contests`에 두면 외부인에게도 읽혀 응시자가 미리 볼 수 있으므로 별도 테이블로 떼어 출제자만 읽게 한다 |

**옮기지 않은 것**: `qz_profiles.role`은 공고 2.7.2항이 금지하므로 그대로 둔다.

### 2.3 생성 열과 제약

```sql
-- 대회 길이 6분~24시간
constraint qz_contests_duration
  check (ends_at - starts_at >= interval '6 minutes'
     and ends_at - starts_at <= interval '24 hours')

-- 한 대회에 한 번만 응시
constraint qz_attempts_once unique (contest_id, player_id)

-- 지각은 계산해서 넣는다. 클라이언트가 못 건드린다.
late boolean generated always as (
  submitted_at is not null
  and submitted_at - started_at > interval '300 seconds'
) stored

-- 선택지는 반드시 4개
check (array_length(choices, 1) = 4)
check (correct_choice between 1 and 4)
```

### 2.4 순위표 뷰

외부인도 봐야 하므로 뷰를 만들고 `security_invoker = false`(정의자 권한)로 둔다.
이렇게 하면 밑의 테이블 RLS를 거치지 않으면서도 **안전한 열만** 나간다.
이메일과 `player_id`는 뷰에 넣지 않는다 (공고 2.3절 4번).

```sql
create view qz_leaderboard with (security_invoker = false) as
select contest_id, display_name, score, elapsed_sec,
       rank() over (partition by contest_id
                    order by score desc, elapsed_sec asc) as rank
from (
  select a.contest_id, p.display_name, a.score,
         floor(extract(epoch from (a.submitted_at - a.started_at)))::int as elapsed_sec
  from qz_attempts a
  join qz_profiles p on p.user_id = a.player_id
  where a.submitted_at is not null
    and a.submitted_at - a.started_at <= interval '300 seconds'
) t;
```

- `rank()`를 쓴다. `dense_rank()`는 1, 1, 2가 되어 공고 2.3절 4번(1, 1, 3)에 어긋난다.
- 지각·미제출은 `where`에서 빠진다.

### 2.5 접근 제한 — 테이블·열 권한

RLS보다 **권한이 먼저** 검사된다. 그래서 권한을 먼저 전부 회수하고 필요한 것만 준다.

```sql
revoke all on all tables in schema public from anon, authenticated;
```

| 테이블 | anon | authenticated |
|---|---|---|
| `qz_profiles` | 없음 | SELECT(user_id, display_name, role), INSERT |
| `qz_contests` | SELECT(id, setter_id, title, starts_at, ends_at, created_at) | 같음 + INSERT + UPDATE(title, starts_at, ends_at) |
| `qz_sources` | **없음** | SELECT, INSERT, UPDATE |
| `qz_questions` | SELECT(id, contest_id, body, choices, approved, criterion, evidence, evidence_source, created_at) | 같음 + INSERT + UPDATE(body, choices, correct_choice, approved, criterion, evidence, evidence_source) |
| `qz_attempts` | 없음 | SELECT(…), UPDATE(leave_count) |
| `qz_responses` | 없음 | SELECT |
| `qz_leaderboard`(뷰) | SELECT | SELECT |

**핵심**: `qz_questions.correct_choice`에 SELECT 권한을 **주지 않는다**.
RLS는 행 단위라 "정답 열만 숨기기"를 할 수 없다. 열 권한이 맞는 도구다.
정답이 필요한 두 경우(출제자, 공개 시각 뒤 응시자)는 서버 라우트가 검사 후 내려보낸다.

`qz_profiles`에 UPDATE 권한을 **주지 않는다** → 역할을 바꿀 길이 아예 없다 (공고 2.1절).
`qz_attempts.score`에 UPDATE 권한을 **주지 않는다** → 점수 조작 불가 (공고 2.3절 5번).
`qz_responses`에 INSERT/UPDATE/DELETE 권한을 **주지 않는다** → 답안 수정 불가 (공고 2.2절 4번).

### 2.6 RLS 정책

| 테이블 | 동작 | 조건 |
|---|---|---|
| `qz_profiles` | SELECT | `user_id = auth.uid()` |
| | INSERT | `user_id = auth.uid()` and `role in ('setter','player')` |
| `qz_contests` | SELECT | `true` (외부인 포함) |
| | INSERT | 내 역할이 setter and `setter_id = auth.uid()` and `starts_at > now()` |
| | UPDATE | `setter_id = auth.uid()` and `now() < starts_at` (바꾼 뒤에도 `starts_at > now()`) |
| `qz_sources` | SELECT/INSERT/UPDATE | 그 대회의 출제자만. UPDATE는 `now() < starts_at`까지만 |
| `qz_questions` | SELECT | 그 대회 출제자 **또는** `now() >= ends_at + 300초` and `approved` |
| | INSERT | 그 대회 출제자 and `now() < starts_at` and `approved = false` |
| | UPDATE | 그 대회 출제자 and `now() < starts_at` |
| `qz_attempts` | SELECT | `player_id = auth.uid()` **또는** 그 대회 출제자 |
| | UPDATE | `player_id = auth.uid()` and `submitted_at is null` (열 권한으로 `leave_count`만) |
| | INSERT | **정책 없음** — 클라이언트 직접 삽입 불가. 서버 라우트가 만든다 |
| `qz_responses` | SELECT | 그 응시가 내 것일 때만 |

**응시 중 문항은 왜 직접 못 읽게 하나**: 응시자가 응시를 시작하기 전에 PostgREST로
`qz_questions`를 통째로 읽으면 미리 검색할 시간이 생긴다. 이는 공고 1.2절이 말하는
"앱의 허점을 이용한 조작"이다. 그래서 공개 시각 전에는 출제자만 읽고, 응시 중에는
서버 라우트가 그 응시의 순서대로 **정답을 뺀** 문항만 내려보낸다.

### 2.7 트리거

RLS 정책만으로 표현할 수 없는 규칙을 DB에서 막는다.

1. **`qz_questions` 승인 조건** (공고 2.5절 3번)
   `approved`가 false → true로 바뀔 때 네 가지를 확인하고 하나라도 어기면 예외를 던진다.
   - 본문이나 선택지에 최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 `criterion`이 비면 안 됨
   - `evidence`가 비면 안 되고, 그 대회 `qz_sources.body` 안에 **그대로 들어 있어야** 함
   - `evidence_source`가 비면 안 됨
   - `choices` 4개가 서로 달라야 함 (공백 정리 후 비교)

2. **`qz_questions` 시작 뒤 잠금** (공고 2.2절 3번)
   `now() >= starts_at`이면 INSERT·UPDATE·DELETE 모두 예외.

3. **`qz_attempts` 이탈 횟수** (공고 2.2절 8번)
   `leave_count`는 줄어들 수 없다. 한 번에 1씩만 는다.

4. **`qz_profiles` 역할 고정**
   UPDATE 권한을 주지 않지만, 혹시를 대비해 `role` 변경 시 예외를 던진다.

## 3. 시각 다루기

- 모든 판단은 **DB·서버의 `now()`** 로 한다. 브라우저 시계를 쓰지 않는다.
- 채점 프로그램은 `contest-starts`/`contest-ends`에 **한국 시각**을 넣는다.
  - `datetime-local` 칸 → `2026-12-15T09:00` (시간대 없음)
- Vercel 서버는 UTC로 돈다. 그래서 **시간대 없는 값은 KST(+09:00)로 해석**해 저장한다.

```ts
// "2026-12-15T09:00" → 2026-12-15T00:00:00Z
function kstLocalToInstant(local: string): Date {
  const s = local.length === 16 ? `${local}:00` : local;
  return new Date(`${s}+09:00`);
}
```

- 화면에 보일 때는 반대로 `Asia/Seoul`로 찍는다.
- 이미 시간대가 붙어 온 값(`...+09:00`, `...Z`)은 그대로 쓴다.

## 4. 섞기 설계 (공고 2.2절 7번)

응시를 만들 때 서버가 한 번 섞고 **저장**한다. 이어 풀 때 같은 순서를 보여야 하기 때문이다.

- `question_order`: 승인 문항 id를 섞은 배열
- `choice_order`: `{ "<question_id>": [3, 1, 4, 2] }`
  - 뜻: 화면 1번째 선택지 = 원래 3번, 2번째 = 원래 1번, …

제출할 때 화면 번호를 **원래 번호로 되돌려** `qz_responses.choice`에 넣는다
(공고 2.7.3항: "섞기 전 순서의 번호").

```ts
const originalChoice = choiceOrder[questionId][shownIndex - 1];
```

## 5. 화면 설계

| 경로 | 보는 사람 | 주요 표지 |
|---|---|---|
| `/` | 모두 | `login-email`·`login-password`·`login-submit`·`login-github`(비로그인), `logout`(로그인), 대회 목록 `contest-link`, 출제자면 대회 개최 칸과 `contest-new`, `build-sha`, `submitter` |
| `/role` | 역할 미정 | 역할 고르기 (한 번만) |
| `/contests/new` | 출제자 | `contest-title`·`contest-starts`·`contest-ends`·`contest-save` |
| `/contests/[id]` | 모두 | 대회 정보, 순위표, `leaderboard-link`; 출제자면 `source-text`·`source-save`·`ai-draft`·문항 넣기 칸·초안 목록·응시 목록 링크; 응시자면 `start-attempt`·`my-answers-link` |
| `/contests/[id]/attempt` | 응시자 | `attempt-question`×N, 각 안에 `answer-choice`×4, `submit-answers`, `result` |
| `/contests/[id]/attempts` | 출제자 | 응시 목록, `leave-count` |
| `/contests/[id]/leaderboard` | 모두 | `leaderboard-row`, `rank`, `name`, `score`, `elapsed` |
| `/contests/[id]/me` | 응시자 | `my-answers`, `my-score`, `my-answer-row`, `my-choice`, `correct-choice` |

**12/04 보완판 반영**

- 첫 화면 대회 목록: 시작 전·진행 중·끝난 대회를 **모두**, 한 화면에. 쪽 나누기·더 보기 없음.
- 응시 화면: 그 응시의 문항 **전체를 한 화면에**. 「다음」으로 넘기지 않음.
- `answer-choice`는 그 문항의 `attempt-question` **안에**.
- 초안 카드: 본문을 **글자로** 보이고 같은 카드 안에 `question-approve`를 둔다.
  입력 칸 value로만 두지 않는다.
- 제한 시간이 지나도 응시 화면과 제출 단추가 **그대로 살아 있다**.

**되돌아가는 방법**: 모든 화면 위쪽에 「대회 목록」 링크를 둔다. 응시 화면만 예외로,
실수로 나가면 이탈로 세어지므로 확인을 거친다(막지는 않는다).

## 6. 서버 라우트

| 경로 | 하는 일 | 쓰는 키 |
|---|---|---|
| `POST /api/role` | 역할 한 번 정하기 | 사용자 세션 |
| `POST /api/contests` | 대회 개최 | 사용자 세션 |
| `POST /api/sources` | 자료 저장 | 사용자 세션 |
| `POST /api/questions` | 문항 초안 저장 | 사용자 세션 |
| `POST /api/questions/approve` | 승인 (4조건 재검사) | 사용자 세션 |
| `POST /api/ai-draft` | OpenRouter로 초안 생성 | AI 키(서버) |
| `POST /api/attempts/start` | 응시 시작, 섞어서 저장 | secret 키 |
| `GET /api/attempts/[id]` | 그 응시의 문항(정답 제외) | secret 키 |
| `POST /api/attempts/[id]/leave` | 이탈 횟수 +1 | 사용자 세션 |
| `POST /api/attempts/[id]/submit` | 채점·점수 저장 | secret 키 |
| `GET /api/contests/[id]/answers` | 정답 (출제자 또는 공개 시각 뒤 본인) | secret 키 |

secret 키를 쓰는 라우트는 RLS를 지나치므로, **라우트 안에서 역할·소유권·시각을 다시 검사한다**.
사용자 세션을 쓰는 라우트는 RLS가 한 번 더 걸러 준다.

## 7. AI 문항 초안

- OpenRouter에 자료를 보내 4지선다 초안 N개를 JSON으로 받는다.
- 받은 초안은 **승인되지 않은 상태**로 저장한다.
- 실패(키 없음, 응답 오류, JSON 깨짐, 시간 초과)하면 `result`에 「실패」로 시작하는 글을 보이고
  손으로 넣는 칸을 안내한다. 화면은 계속 쓸 수 있어야 한다.
- AI가 만든 초안도 승인 4조건을 똑같이 거친다.

## 8. 환경 변수

| 이름 | 어디에 | 브라우저 노출 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel, `.env.local` | 됨 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel, `.env.local` | 됨 (publishable 키) |
| `SUPABASE_SECRET_KEY` | Vercel, `.env.local` | **안 됨** |
| `OPENROUTER_API_KEY` | Vercel, `.env.local` | **안 됨** |
| `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` | Vercel이 자동 주입 | 됨 |
| `NEXT_PUBLIC_SUBMITTER` | Vercel, `.env.local` | 됨 (학번 끝 4자리 + 이름) |

`.env.local`은 `.gitignore`에 있다. 커밋 기록에도 키가 남지 않게 `/마감판` 명령에서 확인한다.
