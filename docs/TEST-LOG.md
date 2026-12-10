# 시험 기록

`docs/TEST-PLAN.md`의 항목을 실제로 돌린 결과를 적는다.
**돌리지 않은 항목은 「안 돌림」으로 둔다.** 통과 여부는 실제 출력으로만 판단한다.

---

## 2026-12-10 · 접근 제한 1차 점검 (Supabase MCP)

- 대상: Supabase 프로젝트 `kmzmbjeburmbviroyvqx` (강의 8장 실습 프로젝트에 `qz_` 테이블 추가)
- 방법: Supabase MCP의 `execute_sql`로 `set local role`을 써서 `anon`·`authenticated`
  역할로 바꾼 뒤 직접 질의. PostgREST HTTP 요청은 작업 환경의 네트워크 허용 목록에
  Supabase 도메인이 없어 **아직 못 돌렸다**.
- 적용 상태: 테이블 6개, 트리거 5개, 뷰 1개, 정책 14개, 제출 함수 1개

### 테이블·정책 상태

| 테이블 | RLS | 정책 수 |
|---|---|---|
| `qz_profiles` | 켜짐 | 2 |
| `qz_contests` | 켜짐 | 3 |
| `qz_sources` | 켜짐 | 3 |
| `qz_questions` | 켜짐 | 3 |
| `qz_attempts` | 켜짐 | 2 |
| `qz_responses` | 켜짐 | 1 |

### 열 권한 — `qz_questions`

`information_schema.column_privileges` 조회 결과, `anon`과 `authenticated`에 SELECT가 있는 열은
`id, contest_id, body, choices, approved, criterion, evidence, evidence_source, origin, created_at`
**10개뿐이고 `correct_choice`는 없다.**

### 돌린 질의와 결과

| 번호 | 역할 | 질의 | 기대 | 실제 결과 |
|---|---|---|---|---|
| H1 | `anon` | `select correct_choice from qz_questions limit 1` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_questions` |
| H4 | `anon` | `select count(*) from qz_profiles` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_profiles` |
| H5 | `anon` | `select count(*) from qz_sources` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_sources` |
| H6 | `anon` | `select count(*) from qz_contests` | 보여야 함 | **통과** — 오류 없이 `0` |
| — | `anon` | `select count(*) from qz_leaderboard` | 보여야 함 | **통과** — 오류 없이 `0` |
| — | `anon` | `select count(*) from qz_questions where approved` | 보여야 함 | **통과** — 오류 없이 `0` (정답 열을 뺀 질의는 허용됨) |
| H1' | `authenticated` | `select correct_choice from qz_questions limit 1` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_questions` |
| H7 | `authenticated` | `update qz_profiles set role = 'setter'` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_profiles` |
| H8 | `authenticated` | `update qz_attempts set score = 999` | 막힘 | **통과** — `ERROR: 42501: permission denied for table qz_attempts` |

### 아직 안 돌린 것

아래는 데이터(계정·대회·문항·응시)가 있어야 하므로 채점용 계정을 만든 뒤에 돌린다.

- H2, H3 (`qz_attempts`, `qz_responses` 외부인 읽기)
- H9~H19 (남의 답안, 두 번째 응시, 이탈 횟수 되돌리기, 승인 조건 우회, 시작 뒤 수정 등)
- H20 (클라이언트 번들·API 응답에 키나 정답이 섞였는지)
- B1~B8 기본 기능 전부
- R1~R20 규칙 준수 전부
- T1~T3 시각 시험
- 표지 점검 (배포 뒤 화면마다)

### 남은 한계

PostgREST에 HTTP로 직접 요청하는 시험(`curl`)을 아직 못 돌렸다.
역할을 바꿔 질의한 결과와 같은 권한 체계를 거치지만, **같은 시험은 아니다.**
배포 뒤에 브라우저나 다른 경로로 다시 확인해야 한다.

---

## 2026-12-10 · 접근 제한 2차 점검 (배포 앱에서 실제 HTTP 요청)

- 대상: 배포 앱 `https://quiz-contest-final-nu.vercel.app` (커밋 `e4b8dee`)
- 방법: 배포한 앱 화면을 브라우저로 열고, 그 페이지의 콘솔에서 `fetch`로
  Supabase PostgREST에 직접 요청. 1차 점검 때 "못 돌렸다"고 적은 HTTP 시험을 이번에 돌렸다.
- 쓴 키: publishable(anon) 키. 외부인과 똑같은 조건이다.

| 번호 | 요청 | 기대 | 실제 응답 |
|---|---|---|---|
| H1 | `GET /rest/v1/qz_questions?select=correct_choice&limit=1` | 막힘 | **401** · `{"code":"42501", ... "message":"permission denied for table qz_questions"}` |
| H6 | `GET /rest/v1/qz_contests?select=id,title&limit=1` | 보여야 함 | **200** · `[]` |
| — | `GET /rest/v1/qz_leaderboard?select=*&limit=1` | 보여야 함 | **200** · `[]` |

열 단위 권한이 화면이 아니라 **요청 수준에서** 정답을 막는 것을 확인했다.
1차 점검에서 `set local role`로 본 결과와 같은 결론이다.

### 표지 확인 (배포 앱 첫 화면, 비로그인)

| 표지 | 값 |
|---|---|
| `build-sha` | `e4b8dee` (그때 배포된 커밋과 일치) |
| `submitter` | `1922 김루아` |

---

## 2026-12-10 · 배포 설정에서 찾은 문제

### 환경 변수에 여러 변수가 한 칸에 들어감

- 증상: 첫 화면에 `TypeError: Cannot convert argument to a ByteString because the
  character at index 236 has a value of 44608 which is greater than 255.`
- 원인: `NEXT_PUBLIC_SUPABASE_ANON_KEY` 값에 키(208자) 뒤로 줄바꿈과
  `NEXT_PUBLIC_SUBMITTER=1922 김루아` 가 그대로 이어 붙어 있었다.
  208 + 1 + `NEXT_PUBLIC_SUBMITTER=1922 `(27자) = 236번째 글자가 '김'(U+AE40, 44608)이다.
- 확인 방법: 배포된 클라이언트 번들에서 키 바로 뒤 20글자를 꺼내 봄
  → `"\nNEXT_PUBLIC_SUBMIT"`
- 고침: Vercel에서 그 변수를 지우고 키만 넣어 다시 만듦.
  `NEXT_PUBLIC_` 접두사가 붙은 변수는 Type을 `Config`로 해야 저장된다.

### 오류 내용이 화면에 그대로 노출됨 (앱 코드 문제)

- 첫 화면이 Supabase 오류 메시지를 사용자 화면에 그대로 찍고 있었다.
- 오류 글에 내부 구조나 설정 값이 섞여 나갈 수 있다 (웹 앱 보안 수칙 위반).
- 노출 전 판: 커밋 `a6533aa` · 고친 판: 커밋 `e4b8dee`
- `a6533aa` 판은 그 배포의 고정 주소에 아직 남아 있어 고치기 전 화면을 확인할 수 있다.
