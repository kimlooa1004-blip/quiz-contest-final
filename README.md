# 공정한 온라인 퀴즈 대회 웹 앱

2026학년도 기말 과제. 출제자가 퀴즈 대회를 열고, 응시자가 제한 시간 안에 문항을 풀고,
앱이 순위표를 보여 준다.

- **앱 주소**: https://quiz-contest-final-nu.vercel.app
- **제출자**: 1922 김루아

## 쓰는 법

### 출제자
1. 첫 화면에서 로그인하고 역할을 「출제자」로 정한다. 역할은 나중에 바꿀 수 없다.
2. 첫 화면의 「대회 개최」 칸에 이름·시작 시각·종료 시각을 넣고 저장한다.
   대회 길이는 6분 이상 24시간 이하, 시작 시각은 지금 이후여야 한다.
3. 대회 화면에서 자료를 붙여 넣어 저장하고, 「AI로 문항 초안 만들기」를 누르거나
   「문항 넣기」 칸에 직접 적어 초안을 만든 뒤 승인한다. 승인한 문항만 대회에 쓰인다.
   시작 시각이 지나면 더 고칠 수 없다. 「응시 목록」에서 응시자별 이탈 횟수를 본다.

### 응시자
1. 첫 화면에서 로그인하고 역할을 「응시자」로 정한다.
2. 대회 목록에서 대회 화면으로 가서 「응시 시작」을 누른다.
   진행 중이고 승인 문항이 5~20개여야 누를 수 있다.
3. 문항 전체가 한 화면에 나온다. 제한 시간 300초 안에 「답안 제출」을 누른다.
   점수는 바로 보이고, 문항별 정오는 정답 공개 시각(종료 시각 + 300초) 뒤에 보인다.

### 외부인 (로그인하지 않은 사람)
1. 첫 화면에서 모든 대회 목록을 본다.
2. 대회 이름을 눌러 대회 화면으로 간다.
3. 대회 화면이나 「순위표 화면으로 가기」에서 순위표를 본다.

## 선택한 접근 제한 방식

**강의 7장 방식과 강의 8장 방식을 함께 쓴다.**

publishable(anon) 키가 공개 제출물(공고 4.1절 3번)이므로, 채점자는 브라우저를 거치지 않고
PostgREST에 직접 요청할 수 있다. 화면에서 단추를 숨기는 것만으로는 부족하다고 보고 두 겹으로 막았다.

- **강의 8장 방식** — 모든 `qz_` 테이블에 RLS를 켜고 규칙을 정책으로 적었다.
  권한은 전부 회수한 뒤 필요한 것만 주었다. 특히 `qz_questions.correct_choice` 에는
  **열 단위 SELECT 권한을 주지 않아** 정답이 직접 요청으로 새지 않는다.
  정책으로 표현할 수 없는 규칙(승인 4조건, 응시 시작 조건, 답안 수정 금지)은 트리거로 막았다.
- **강의 7장 방식** — 브라우저는 서버 라우트하고만 말한다. 라우트가 역할·소유권·시각을
  다시 검사하고 필요한 열만 골라 내려보낸다. secret 키는 서버 환경 변수에만 둔다.

자세한 내용은 `docs/DESIGN.md` 2절에 있다.

## 공고 2.7.3항에서 바꾼 DB 구조

공고 2.7.2항이 허용한 범위에서 아래를 더했다. 목록에 있는 테이블·열 이름은 그대로 두었고,
`qz_profiles.role` 은 옮기지 않았다.

### 더한 열

| 테이블 | 더한 열 | 무엇 |
|---|---|---|
| `qz_profiles` | `created_at` | 생성 시각 |
| `qz_contests` | `created_at` | 생성 시각 |
| `qz_questions` | `criterion` | 판단 기준 (공고 2.5절 3번) |
| `qz_questions` | `evidence` | 근거 문장 |
| `qz_questions` | `evidence_source` | 근거의 출처 |
| `qz_questions` | `origin` | `manual`(손 입력) 또는 `ai`(AI 초안) |
| `qz_attempts` | `late` | 지각 여부. `submitted_at - started_at > 300초` 로 계산되는 생성 열 |
| `qz_attempts` | `leave_count` | 응시 화면을 벗어난 횟수 (공고 2.2절 8번) |
| `qz_attempts` | `question_order` | 이 응시의 문항 순서 (`uuid[]`) |
| `qz_attempts` | `choice_order` | 이 응시의 문항별 선택지 순서 (`jsonb`) |

`question_order` 와 `choice_order` 를 저장하는 까닭은, 새로고침하거나 다시 들어와도
같은 순서를 보여야 하기 때문이다 (공고 2.2절 4번·7번).

### 더한 테이블

| 테이블 | 열 | 무엇 |
|---|---|---|
| `qz_sources` | `contest_id`(PK), `body`, `updated_at` | 대회의 자료 (공고 2.5절 4번) |

`qz_contests` 에 자료를 두면 외부인에게도 읽혀 응시자가 문항을 미리 짐작할 수 있으므로
별도 테이블로 떼어 그 대회의 출제자만 읽게 했다.

### 더한 뷰·함수

| 이름 | 무엇 |
|---|---|
| `qz_leaderboard` (뷰) | 순위표. 지각·미제출 제외, 이메일 비노출, `rank()` 로 1·1·3 처리 |
| `qz_submit_attempt(uuid, jsonb)` | 제출·채점을 한 트랜잭션에서 처리. 제출 시각을 DB `now()` 로 못 박음 |
| `qz_my_role()`, `qz_is_setter_of()`, `qz_revealed()`, `qz_norm()` | 정책 안에서 쓰는 도우미 |

전체 정의는 `db/schema.sql` 에 있다.

## 문서 경로

공고 3.3절 2번의 기본 경로를 그대로 쓴다.

| 문서 | 경로 |
|---|---|
| 과제 공고 | `docs/기말_과제_공고_261126.md`, `docs/기말_과제_공고_261204.pdf` |
| PRD | `docs/PRD.md` |
| 설계 | `docs/DESIGN.md` |
| 구현 계획 | `docs/PLAN.md` |
| 시험 계획 | `docs/TEST-PLAN.md` |
| 채점용 표지 목록 | `docs/testids.txt` |
| 작업 지침 | `CLAUDE.md` |
| 커스텀 명령어 | `.claude/commands/` |
| 서브에이전트 | `.claude/agents/` |
| 스킬 | `.claude/skills/` |
| DB 정의 | `db/schema.sql` |
| 보고서 | `report/` |

## 개발 환경

```bash
npm install
cp .env.example .env.local   # 값을 채운다. .env.local 은 커밋하지 않는다.
npm run dev
```

DB는 `db/schema.sql` 을 Supabase SQL Editor에 붙여 넣어 적용한다.

환경 변수는 `.env.example` 을 참고한다. `NEXT_PUBLIC_` 이 붙지 않은 값
(`SUPABASE_SECRET_KEY`, `OPENROUTER_API_KEY`)은 브라우저로 내려보내지 않는다.

## Playwright MCP

배포 앱을 브라우저로 시험하는 데 Playwright MCP를 쓴다. 저장소 뿌리의 `.mcp.json`에
서버를 적어 두었으므로, 이 폴더에서 클로드 코드를 열면 그대로 잡힌다.

```
claude
```

처음 열 때 이 저장소의 MCP 서버를 쓸지 묻는다. 허용하면 `mcp__playwright__*` 도구가
생긴다. (공고 3.3절 4번)
