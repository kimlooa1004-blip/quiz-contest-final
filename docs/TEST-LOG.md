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
