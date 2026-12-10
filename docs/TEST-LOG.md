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

---

## 2026-12-10 · 규칙 시험 (DB 수준, 사용자별 가장)

- 방법: Supabase MCP의 `execute_sql`에서 `set local role authenticated` 와
  `set local request.jwt.claims` 로 특정 사용자인 척하고 질의했다.
  이렇게 하면 `auth.uid()` 가 그 사용자로 잡혀 RLS 정책과 트리거가 실제와 똑같이 걸린다.
- 시험용 계정: `qa.setter1@example.com`(출제자), `qa.player1~3@example.com`(응시자)
  — 채점용 계정 5개와 별개다.

### 대회 개최

| 번호 | 시험 | 결과 | 무엇이 막았나 |
|---|---|---|---|
| R6a | 대회 길이 5분 | 통과(막힘) | `qz_contests_duration` CHECK 제약 |
| R6b | 대회 길이 25시간 | 통과(막힘) | `qz_contests_duration` CHECK 제약 |
| R7 | 시작 시각을 과거로 | 통과(막힘) | RLS `qz_contests_insert_setter` |
| R4 | `setter_id` 를 남의 것으로 | 통과(막힘) | RLS `qz_contests_insert_setter` |
| R1 | 응시자가 대회 개최 | 통과(막힘) | RLS (`qz_my_role() = 'setter'`) |
| R2 | 응시자가 역할을 setter로 | 통과(막힘) | `permission denied for table qz_profiles` (UPDATE 권한 미부여) |
| B1 | 정상 대회 개최 | 통과 | — |

### 시작 시각이 지난 뒤 잠금

| 번호 | 시험 | 결과 | 비고 |
|---|---|---|---|
| R8 | 시작 시각이 지난 대회에 문항 추가 | 통과(막힘) | `대회가 이미 시작되어 문항을 바꿀 수 없습니다. (공고 2.2절 3번)` — 시작 10분 뒤로 잡아 둔 대회에 뒤늦게 문항을 넣으려다 트리거에 걸렸다 |

### 승인 4조건 (공고 2.5절 3번)

| 번호 | 시험 | 결과 | 트리거가 돌려준 말 |
|---|---|---|---|
| A1 | 최상급 표현인데 판단 기준 없음 | 통과(막힘) | 최상급 표현이 있으므로 판단 기준을 적어야 합니다. |
| A2 | 근거 문장이 자료에 없음 | 통과(막힘) | 근거 문장이 자료에 그대로 들어 있지 않습니다. |
| A3 | 근거의 출처가 비어 있음 | 통과(막힘) | 근거의 출처를 적어야 합니다. |
| A4 | 선택지 4개가 서로 다르지 않음 | 통과(막힘) | 선택지 4개가 서로 달라야 합니다. |
| R5 | `approved=true` 로 바로 등록 | 통과 | 트리거가 `approved=false` 로 강제 (6개 저장, 승인 0개) |
| B2 | 조건 갖춘 문항 6개 승인 | 통과 | 6개 승인됨 |

### 응시

| 번호 | 시험 | 결과 | 무엇이 막았나 |
|---|---|---|---|
| R3 | 출제자가 자기 대회에 응시 | 통과(막힘) | `qz_attempts_insert_guard` 트리거 |
| B3a | 응시자가 응시 시작 | 통과 | — |
| R11 | 같은 대회에 두 번째 응시 | 통과(막힘) | `qz_attempts_once` 유니크 제약 |
| H8 | 응시자가 자기 점수를 999로 | 통과(막힘) | `permission denied for table qz_attempts` |
| B3b | 이탈 횟수 1 올리기 | 통과(허용) | 앱은 이탈을 막지 않고 세기만 한다 |
| H13b | 이탈 횟수를 1 → 0 으로 | 통과(막힘) | 이탈 횟수는 줄어들 수 없습니다. |
| R15 | 응시자마다 문항 순서 섞기 | 통과 | 두 응시의 `question_order` 가 서로 다름 |

### 제출·채점

| 번호 | 시험 | 결과 | 실제 값 |
|---|---|---|---|
| B3 | 제출과 채점 | 통과 | `{"late": false, "score": 4, "elapsed_sec": 35}` (6문항 중 4개 정답 선택) |
| R12 | **제한 시간 뒤 제출 (12/04 보완)** | 통과 | 529초 경과, **6문항 모두 정답을 골랐는데 0점**, `late=true` |
| R12b | 이미 제출한 응시를 다시 제출 | 통과(막힘) | 이미 제출한 응시입니다. |
| H10 | 제출한 답안 고치기 | 통과(막힘) | `permission denied for table qz_responses` |
| B4 | 내 답안 읽기 | 통과 | 6행 보임 |
| H9 | 남의 답안 읽기 | 통과(막힘) | 0행 보임 |
| H17 | 공개 시각 전 문항 읽기 | 통과(막힘) | 0행 보임 |

### 순위표 (공고 2.3절 4번)

| 번호 | 시험 | 결과 |
|---|---|---|
| B5 | 순위표 | 통과 — 시험응시자3 6점 10초 1위, 시험응시자1 4점 35초 2위 |
| R19 | 지각 제출이 순위표에 | 통과(빠짐) — 529초 제출자는 나오지 않음 |
| — | 미제출이 순위표에 | 통과(빠짐) |
| R14 | 동점 처리 | 통과 — `rank()` 로 1, 1, 3, 4. (`dense_rank()` 였다면 1, 1, 2, 3 이 되어 공고 위반) |

---

## 2026-12-10 · 배포 앱 화면 점검 (외부인, 비로그인)

| 번호 | 시험 | 결과 |
|---|---|---|
| — | 첫 화면 대회 목록 | 대회 2개가 `contest-link` 로 보임, 상태(진행 중/시작 전/끝남) 표시됨 |
| — | 쪽 나누기·「더 보기」 단추 (12/04 보완) | **없음** |
| B6 | 외부인이 대회 화면을 거쳐 순위표 확인 | 통과 — `leaderboard-row` 2행 |
| — | `rank`·`score`·`elapsed` 에 숫자만 | 통과 — `1`/`6`/`10`, `2`/`4`/`35` |
| R20 | 순위표에 이메일 | 통과 — 화면에 `@` 가 없음 |
| — | 대회 화면의 표지 | `leaderboard-row`, `rank`, `name`, `score`, `elapsed`, `leaderboard-link`, `build-sha`, `submitter` |

### 페이지 소스 누출 점검 (외부인)

대회 화면 HTML 전체(9,129자)를 검사했다. 아래가 모두 **없음**으로 나왔다.

- 문항 본문
- `correct_choice` 라는 글자
- 근거 문장
- 대회의 자료 본문
- `service_role` / `SUPABASE_SECRET` / `sk-or-v1` 흔적

「정답」이라는 글자는 대회 화면 머리의 **「정답 공개 <시각>」** 안내 하나뿐이고,
`my-answer-row` 안에는 없다 (공고 2.6.7항은 `my-answer-row` 안만 제한한다).

---

## 아직 안 돌린 것

화면을 직접 조작해야 하는 항목이라 로그인이 필요하다.

- B2(화면에서 문항 넣고 승인), B3(화면에서 응시·제출), B4(내 답안 화면),
  B7(깃허브 로그인), B8(AI 초안 단추)
- 12/04 보완 중 화면으로 확인할 것
  - 응시 화면에 문항 **전체**가 한 화면에 나오는가
  - `answer-choice` 가 그 문항의 `attempt-question` **안에** 있는가
  - 제한 시간이 지난 뒤 다시 들어가도 화면과 제출 단추가 남아 있는가
  - 초안 카드 안에 본문이 **글자로** 보이고 `question-approve` 가 같은 카드에 있는가
- T1~T3 시각 시험 (`datetime-local` 에 한국 시각을 넣었을 때 DB 저장 값)
- 응시 화면 HTML 에 정답이 섞여 나가지 않는지

---

## 2026-12-10 · 배포 앱 화면 점검 (출제자로 로그인)

채점용 계정 `출제자1`(`haewoong150+setter1@gmail.com`)로 배포 앱에 로그인해서 확인했다.
비밀번호는 교수가 쪽지로 보낸 값을 그대로 썼다.

### 통과한 것

| 번호 | 시험 | 결과 |
|---|---|---|
| — | 채점용 계정 이메일·비밀번호 로그인 | 통과 — `출제자1 출제자` 로 표시되고 대회 개최 칸이 나타남 |
| B1 | 화면에서 대회 개최 | 통과 |
| T1 | **시각 칸에 한국 시각 넣기** | 통과 — `datetime-local` 칸에 `2026-12-15T09:00` 입력 → DB `2026-12-15 00:00:00+00` → 화면 `2026-12-15 09:00` |
| — | 대회 길이 24시간(상한) | 통과 — 제약을 통과해 저장됨 |
| — | 정답 공개 시각 계산 | 통과 — 종료 `09:00` → 공개 `09:05` (종료 + 300초) |
| — | 자료 저장 | DB에 135자 저장 확인 |
| — | 문항 저장 | DB에 1행 저장 확인 (`approved=false`, 근거·출처 그대로) |

### 찾은 문제 — 출제자 화면이 저장된 자료와 문항을 못 보여 줌

**증상**

- 자료를 저장하면 「자료를 저장했습니다」가 뜨는데 자료 칸은 빈칸으로 남는다.
- 문항을 저장하면 「초안으로 저장했습니다」가 뜨는데 초안 목록은 「초안 (0개)」이다.
- 새로고침해도 같다.

**확인한 결과 (고치기 전, 커밋 `e4b8dee` 판)**

```
qz_sources   : 1행, 자료 135자  "대한민국의 수도는 서울이다. 서울의 인구는 2025년 기준 약 933만 …"
qz_questions : 1행, body "대한민국의 수도는 어디인가?", approved=false
화면         : 자료 칸 빈칸(안내 문구만), "초안 (0개) / 초안이 없습니다."
```

**원인**

배포 환경 변수 `SUPABASE_SECRET_KEY` 에 secret 키가 아닌 키가 들어가 있었다.
출제자 화면은 정답까지 읽어야 해서 secret 키로 질의하는데, 권한이 없으니
RLS와 테이블 권한에 막혀 빈 결과가 돌아왔다.

**앱 코드의 잘못**

설정이 틀린 것과 별개로, 코드가 그 오류를 **버리고** 있었다.

```ts
const [{ data: src }, { data: qs }] = await Promise.all([...]);
sourceText = src?.body ?? '';          // 오류를 보지 않는다
questions  = (qs ?? []) as QuestionRow[];
```

그래서 권한 오류가 「자료 없음 / 초안 0개」라는 멀쩡해 보이는 화면으로 둔갑했다.
설정이 틀렸다는 사실을 화면만 봐서는 알 수 없었다.

**고친 것** (커밋 `712997b`)

- 대회 화면: 자료·문항 읽기에서 오류가 나면 화면에 알리고, 저장된 내용이
  지워진 것이 아님을 함께 안내한다.
- `supabaseAdmin()`: secret 키 자리에 publishable(anon) 키가 들어오면 바로 예외를 던진다.
  조용히 빈 결과를 돌려주는 것보다 크게 실패하는 편이 낫다.

### 아직 안 돌린 것

secret 키를 고치고 다시 배포한 뒤에 이어서 확인한다.

- 초안 카드 배치 (본문이 글자로 보이는지, `question-approve` 가 같은 카드 안인지) — 12/04 보완
- 화면에서 문항 승인 (B2)
- AI 초안 단추 (B8)
- 응시 화면 (문항 전체 한 화면, `answer-choice` 위치, 제한 시간 뒤 제출) — 12/04 보완
- 내 답안 화면 (B4)
- 깃허브 로그인 (B7)
- 응시 화면 HTML 에 정답이 섞이는지

## 2026-12-10 출제자 화면 — 승인 뒤 화면 갱신이 느린 것을 찾음

대회 `9f03e4d2`(시험용)에서 배포 앱 화면으로 확인했다. 고치기 전 상태의 기록이다.

### 가. 문항 저장 — 즉시 반영됨

「문항 넣기」에 본문 `서울 지하철 1호선 개통 연도는?`을 채워 `question-save`를 누르고
5초 뒤 화면을 읽은 결과:

```
초안 (1개)
손으로 넣음 · 정답 1번
서울 지하철 1호선 개통 연도는?
1974년 / 1980년 / 1965년 / 1990년
근거 문장: 서울 지하철 1호선은 1974년에 개통하였다.
승인
승인한 문항 (1개)
대한민국의 수도는 어디인가?
```

본문이 글자로 보이고 `question-approve`가 같은 카드 안에 있다. (12/04 보완 충족)

### 나. 승인 — 5초 뒤에도 화면이 그대로였음

`question-approve`를 누르고 5초 뒤 화면:

```
초안 (1개)
서울 지하철 1호선 개통 연도는?
...
승인          ← 승인 단추가 남아 있다
승인한 문항 (1개)
승인했습니다.  ← result 는 성공을 알렸다
```

### 다. DB는 이미 바뀌어 있었음 — 승인 자체는 성공

```sql
select body, approved from qz_questions where contest_id = '9f03e4d2-...';
```
```
대한민국의 수도는 어디인가?      | true
서울 지하철 1호선 개통 연도는?   | true
```

`/api/questions/approve`는 `update ... select('id')` 로 바뀐 행을 확인하고, 0개면 403을
돌려준다. 즉 거짓 성공이 아니었다.

### 라. 몇 분 뒤 같은 화면을 새로고침 없이 다시 읽으니 제대로 바뀌어 있었음

```
초안 (0개)
초안이 없습니다.
승인한 문항 (2개)
대한민국의 수도는 어디인가?
서울 지하철 1호선 개통 연도는?
승인했습니다.
```

`승인했습니다.`가 남아 있으므로 전체 새로고침이 아니라 `router.refresh()`가 뒤늦게
도착한 것이다.

### 판단

`router.refresh()`는 동작하지만 **5초 안에 끝나지 않을 때가 있다**. 무료 요금제에서
Vercel 함수와 Supabase가 매 요청마다 깨어나기 때문으로 보인다.

공고 2.6.5항은 `question-approve`를 승인한 문항에 두지 말라고 한다. 채점 프로그램이
승인 직후 화면을 확인하면 아직 단추가 남아 있을 수 있다. 서버 응답을 기다리지 않고
화면을 먼저 바꾸도록 고친다.

## 2026-12-10 배포가 막힌 것 — 커밋 작성자 이메일이 깃허브 계정과 안 맞음

고친 판(`ecfe192`)을 푸시했는데 10분이 지나도 배포 앱의 `build-sha`가 옛 커밋
`6c82088` 그대로였다. Vercel Deployments 목록에서 확인한 결과:

```
fix: 저장·승인한 결과를 서버를 기다…   ● Blocked   Production   ecfe192   main   13m ago
chore: 출제자 화면 오류 안내에 서…      ● Ready 1m33s Production  6c82088   main   24m ago
```

Redeploy 창에 까닭이 적혀 있었다.

```
The deployment was blocked because Vercel couldn't find a Git account for the commit author.
Hobby teams do not support collaboration. Please upgrade to Pro to add team members.
```

커밋 작성자를 견주어 보니 이메일이 달랐다.

```
ecfe192 | Kim Looa <kimlooa1004@users.noreply.github.com>        ← 막힘
e4b8dee | kimlooa1004-blip <kimlooa1004-blip@users.noreply.github.com>  ← 배포됨
```

깃허브 아이디는 `kimlooa1004-blip`인데 `-blip`이 빠진 이메일로 커밋해서, Vercel이
작성자를 저장소 주인과 잇지 못하고 막았다. 앱의 문제가 아니라 배포 설정 문제다.

고친 방법: 이력을 덮어쓰지 않고(`git commit --amend` 쓰지 않음, 공고 3.2절·CLAUDE.md 8절)
저장소의 `user.email`을 `kimlooa1004-blip@users.noreply.github.com`으로 맞춘 뒤
올바른 작성자로 커밋을 하나 더 얹어 배포를 다시 돌렸다.

## 2026-12-10 고친 뒤 확인 — 저장·승인이 화면에 반영되는 시간

배포 판 `6c18562`, 대회 `9f03e4d2`, 출제자1 계정으로 화면에서 확인했다.

### 가. 문항 저장

`question-save` 를 누르고

- 1초 뒤: `초안 (0개)` — 아직 서버 응답 전
- 4초 뒤:

```
초안 (1개)
손으로 넣음 · 정답 1번
남산타워의 높이는 몇 미터인가?
236미터 / 180미터 / 300미터 / 150미터
근거 문장: 남산타워의 높이는 236미터이다.
승인
초안으로 저장했습니다. 아래에서 승인하세요.
```

### 나. 승인

`question-approve` 를 누르고

- 2초 뒤: `초안 (1개)` — 아직 서버 응답 전
- 6초 뒤:

```
초안 (0개)
초안이 없습니다.
승인한 문항 (3개)
대한민국의 수도는 어디인가?
서울 지하철 1호선 개통 연도는?
남산타워의 높이는 몇 미터인가?
승인했습니다.
```

승인한 문항 쪽에는 `question-approve` 가 없다. (공고 2.6.5항)

### 다. 남는 지연과 그것을 그대로 둔 까닭

화면은 이제 서버가 **승인을 끝냈다고 답한 직후** 바뀐다. 고치기 전에는 그 뒤에
화면을 다시 받아오는 왕복이 한 번 더 있었다. 그 두 번째 왕복을 없앴다.

첫 번째 왕복(실제로 DB에 쓰는 요청)은 없앨 수 없다. 단추를 누르자마자 화면에서
먼저 「승인함」으로 옮기는 방법도 있지만 쓰지 않았다. 승인 4조건을 어긴 문항을
승인하려 할 때 잠깐이라도 「승인함」으로 보이면, 허점 점검에서 앱이 막지 못한 것으로
읽힐 수 있다. 실제로 막는 쪽이 먼저다.

## 2026-12-10 AI 초안 단추 (공고 2.5절, 기본 기능 ⑧)

배포 판 `6c18562`, 대회 `9f03e4d2`, 출제자1 계정. `ai-draft` 를 눌렀다.

```
초안 5개를 만들었습니다. 아래에서 확인하고 승인하세요.
초안 (5개)
```

만들어진 초안 5개 모두 근거 문장이 자료에서 그대로 나왔고 근거의 출처가 채워져 있었다.

```
AI 초안 · 정답 2번  대한민국의 수도는 무엇인가?
  부산 / 서울 / 대구 / 인천
  근거 문장: 대한민국의 수도는 서울이다.        근거의 출처: 출제자 제공 자료
AI 초안 · 정답 3번  서울의 인구는 2025년 기준으로 얼마인가?
  판단 기준: 인구 수, 2025년 기준
AI 초안 · 정답 3번  남산타워의 높이는 얼마인가?
AI 초안 · 정답 3번  서울 지하철 1호선은 언제 개통되었는가?
AI 초안 · 정답 1번  대한민국에서 가장 큰 섬은 무엇인가?
  판단 기준: (없음)                             ← 「가장」이 있는데 비어 있다
```

### 승인 4조건 1번이 화면에서 막는지 — 일부러 만든 것이 아니라 AI가 낸 초안으로 확인

다섯째 초안은 본문에 「가장」이 있는데 판단 기준이 비어 있다. 그 카드의
`question-approve` 를 눌렀다.

```
막힘: 최상급 표현(가장)이 있으므로 판단 기준을 적어야 합니다.
      무엇으로 잰 것인지, 언제 기준인지를 적습니다.
```

초안은 그대로 `초안 (5개)` 였다. 승인되지 않았다.

이 사례는 일부러 틀리게 만든 것이 아니다. AI가 낸 초안이 마침 조건을 어겨서 그대로
눌러 본 것이다. (공고 3.2절 8번)
