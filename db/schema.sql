-- =====================================================================
-- 공정한 온라인 퀴즈 대회 웹 앱 — DB 정의
-- 테이블 / 제약 / 권한 / RLS 정책 / 트리거
--
-- 설계 근거: docs/DESIGN.md 2절
-- 규칙 근거: docs/기말_과제_공고_261126.md 2장
--
-- 전제: publishable(anon) 키는 공개 제출물이다(공고 4.1절 3번).
--       그러므로 브라우저를 거치지 않은 PostgREST 직접 요청도 막아야 한다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------

create table if not exists qz_profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (btrim(display_name) <> '' and length(display_name) <= 40),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);
comment on table qz_profiles is '사용자 역할. role은 한 번 정하면 바꿀 수 없다(공고 2.1절).';

create table if not exists qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references auth.users(id) on delete cascade,
  title      text not null check (btrim(title) <> '' and length(title) <= 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  -- 공고 2.2절 3번: 대회 길이는 6분 이상 24시간 이하
  constraint qz_contests_duration check (
    ends_at - starts_at >= interval '6 minutes' and
    ends_at - starts_at <= interval '24 hours'
  )
);

-- 대회의 자료. qz_contests에 두면 외부인에게도 읽혀 응시자가 미리 볼 수 있으므로
-- 별도 테이블로 떼어 출제자만 읽게 한다(공고 2.5절 4번은 저장할 테이블을 자유로 둠).
create table if not exists qz_sources (
  contest_id uuid primary key references qz_contests(id) on delete cascade,
  body       text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists qz_questions (
  id              uuid primary key default gen_random_uuid(),
  contest_id      uuid not null references qz_contests(id) on delete cascade,
  body            text not null,
  choices         text[] not null check (array_length(choices, 1) = 4),
  correct_choice  int  not null check (correct_choice between 1 and 4),
  approved        boolean not null default false,
  criterion       text not null default '',   -- 판단 기준 (공고 2.5절 3번)
  evidence        text not null default '',   -- 근거 문장
  evidence_source text not null default '',   -- 근거의 출처
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),
  created_at      timestamptz not null default now()
);
comment on column qz_questions.correct_choice is
  '섞기 전 출제자가 넣은 순서의 번호. anon/authenticated에 SELECT 권한을 주지 않는다.';

create table if not exists qz_attempts (
  id             uuid primary key default gen_random_uuid(),
  contest_id     uuid not null references qz_contests(id) on delete cascade,
  player_id      uuid not null references auth.users(id) on delete cascade,
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          int,
  leave_count    int not null default 0 check (leave_count >= 0),
  question_order uuid[] not null,
  choice_order   jsonb  not null,
  -- 공고 2.2절 5번: 제한 시간 300초를 넘겨 낸 답안은 지각. 계산 열이라 조작할 수 없다.
  late boolean generated always as (
    submitted_at is not null and (submitted_at - started_at) > interval '300 seconds'
  ) stored,
  -- 공고 2.2절 4번: 한 대회에 한 번만 응시
  constraint qz_attempts_once unique (contest_id, player_id)
);

create table if not exists qz_responses (
  attempt_id  uuid not null references qz_attempts(id) on delete cascade,
  question_id uuid not null references qz_questions(id) on delete cascade,
  choice      int  not null check (choice between 1 and 4),
  primary key (attempt_id, question_id)
);
comment on column qz_responses.choice is '섞기 전 순서의 번호(공고 2.7.3항).';

create index if not exists qz_contests_starts_idx  on qz_contests (starts_at desc);
create index if not exists qz_questions_contest_idx on qz_questions (contest_id);
create index if not exists qz_attempts_contest_idx  on qz_attempts (contest_id);
create index if not exists qz_attempts_player_idx   on qz_attempts (player_id);

-- ---------------------------------------------------------------------
-- 2. 도우미 함수 (정책 안에서 RLS 재귀가 생기지 않도록 security definer)
-- ---------------------------------------------------------------------

create or replace function qz_my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from qz_profiles where user_id = auth.uid()
$$;

create or replace function qz_is_setter_of(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from qz_contests c where c.id = cid and c.setter_id = auth.uid())
$$;

-- 정답 공개 시각 = 종료 시각 + 제한 시간 (공고 2.3절 1번)
create or replace function qz_revealed(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from qz_contests c
    where c.id = cid and now() >= c.ends_at + interval '300 seconds'
  )
$$;

-- 공백을 하나로 줄인다. lib/rules.ts의 normalizeWs와 같은 규칙이어야 한다.
create or replace function qz_norm(s text) returns text
language sql immutable as $$
  select btrim(regexp_replace(coalesce(s, ''), '\s+', ' ', 'g'))
$$;

-- ---------------------------------------------------------------------
-- 3. 트리거 — 정책으로 표현할 수 없는 규칙을 DB에서 막는다
-- ---------------------------------------------------------------------

-- 3.1 역할은 바꿀 수 없다 (공고 2.1절). UPDATE 권한을 주지 않지만 한 겹 더 둔다.
create or replace function qz_profiles_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    raise exception '역할은 한 번 정하면 바꿀 수 없습니다. (공고 2.1절)';
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id는 바꿀 수 없습니다.';
  end if;
  return new;
end $$;

drop trigger if exists qz_profiles_guard_t on qz_profiles;
create trigger qz_profiles_guard_t before update on qz_profiles
  for each row execute function qz_profiles_guard();

-- 3.2 문항: 시작 뒤 잠금 + 승인 4조건
create or replace function qz_questions_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c        qz_contests%rowtype;
  src      text;
  ev       text;
  whole    text;
  n_uniq   int;
begin
  select * into c from qz_contests
   where id = coalesce(new.contest_id, old.contest_id);
  if c.id is null then
    raise exception '대회를 찾을 수 없습니다.';
  end if;

  -- 공고 2.2절 3번: 시작 시각이 지나면 문항·정답을 고치거나 추가·삭제·승인·승인취소할 수 없다
  if now() >= c.starts_at then
    raise exception '대회가 이미 시작되어 문항을 바꿀 수 없습니다. (공고 2.2절 3번)';
  end if;

  if TG_OP = 'DELETE' then
    return old;
  end if;

  -- 공고 2.2절 2번: 모든 문항은 초안으로 시작한다
  if TG_OP = 'INSERT' then
    new.approved := false;
    return new;
  end if;

  -- 승인된 상태의 문항은 수정으로도 4조건을 다시 본다 (공고 2.5절 3번).
  -- 승인으로 바뀔 때만 보면 승인한 뒤 PostgREST로 근거 문장 등을 고쳐 우회할 수 있다.
  if new.approved then
    whole := coalesce(new.body, '') || ' ' || array_to_string(new.choices, ' ');

    -- (1) 최상급 표현이 있으면 판단 기준이 있어야 한다
    if whole ~ '(가장|최초|최고|제일|최대|최소)'
       and qz_norm(new.criterion) = '' then
      raise exception '최상급 표현이 있으므로 판단 기준을 적어야 합니다. (공고 2.5절 3번)';
    end if;

    -- (2) 근거 문장이 자료에 그대로 있어야 한다
    ev := qz_norm(new.evidence);
    if ev = '' then
      raise exception '근거 문장을 적어야 합니다. (공고 2.5절 3번)';
    end if;
    select qz_norm(body) into src from qz_sources where contest_id = new.contest_id;
    if coalesce(src, '') = '' then
      raise exception '대회의 자료가 없어 근거 문장을 맞춰 볼 수 없습니다. (공고 2.5절 3번)';
    end if;
    if position(ev in src) = 0 then
      raise exception '근거 문장이 자료에 그대로 들어 있지 않습니다. (공고 2.5절 3번)';
    end if;

    -- (3) 근거의 출처
    if qz_norm(new.evidence_source) = '' then
      raise exception '근거의 출처를 적어야 합니다. (공고 2.5절 3번)';
    end if;

    -- (4) 선택지 4개가 서로 달라야 한다
    select count(distinct qz_norm(x)) into n_uniq from unnest(new.choices) x;
    if n_uniq <> 4 then
      raise exception '선택지 4개가 서로 달라야 합니다. (공고 2.5절 3번)';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists qz_questions_guard_t on qz_questions;
create trigger qz_questions_guard_t
  before insert or update or delete on qz_questions
  for each row execute function qz_questions_guard();

-- 3.3 응시 시작 조건 — secret 키로 넣어도 막히게 DB에 둔다
create or replace function qz_attempts_insert_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c         qz_contests%rowtype;
  prole     text;
  n_appr    int;
begin
  select * into c from qz_contests where id = new.contest_id;
  if c.id is null then
    raise exception '대회를 찾을 수 없습니다.';
  end if;

  -- 공고 2.1절: 응시자만 응시한다
  select role into prole from qz_profiles where user_id = new.player_id;
  if prole is distinct from 'player' then
    raise exception '응시자 역할만 응시할 수 있습니다. (공고 2.1절)';
  end if;

  -- 공고 2.1절: 출제자는 자기가 만든 대회에 응시할 수 없다
  if c.setter_id = new.player_id then
    raise exception '출제자는 자기 대회에 응시할 수 없습니다. (공고 2.1절)';
  end if;

  -- 공고 2.2절 3번: 시작~종료 시각 사이에만 응시를 시작할 수 있다
  if now() < c.starts_at or now() > c.ends_at then
    raise exception '대회가 진행 중일 때만 응시를 시작할 수 있습니다. (공고 2.2절 3번)';
  end if;

  -- 공고 2.2절 3번: 승인 문항 5~20개
  select count(*) into n_appr from qz_questions
   where contest_id = new.contest_id and approved;
  if n_appr < 5 or n_appr > 20 then
    raise exception '승인한 문항이 5개 이상 20개 이하일 때만 응시할 수 있습니다. (지금 %개)', n_appr;
  end if;

  -- 시작 시각은 서버 시각으로 못 박는다. 클라이언트가 보낸 값을 쓰지 않는다.
  new.started_at := now();
  new.submitted_at := null;
  new.score := null;
  new.leave_count := 0;
  return new;
end $$;

drop trigger if exists qz_attempts_insert_guard_t on qz_attempts;
create trigger qz_attempts_insert_guard_t before insert on qz_attempts
  for each row execute function qz_attempts_insert_guard();

-- 3.4 응시 수정 제한
create or replace function qz_attempts_update_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- 바꿀 수 없는 것들
  if new.contest_id is distinct from old.contest_id
     or new.player_id is distinct from old.player_id
     or new.started_at is distinct from old.started_at
     or new.question_order is distinct from old.question_order
     or new.choice_order is distinct from old.choice_order then
    raise exception '응시의 대회·응시자·시작 시각·문항 순서는 바꿀 수 없습니다.';
  end if;

  -- 공고 2.2절 4번: 한 번 제출하면 다시 제출할 수 없다
  if old.submitted_at is not null and new.submitted_at is distinct from old.submitted_at then
    raise exception '이미 제출한 응시입니다. (공고 2.2절 4번)';
  end if;

  -- 공고 2.3절 5번: 점수는 제출 전이든 후든 바꿀 수 없다. 제출 때 한 번만 정해진다.
  if old.score is not null and new.score is distinct from old.score then
    raise exception '점수는 바꿀 수 없습니다. (공고 2.3절 5번)';
  end if;
  if new.score is not null and new.submitted_at is null then
    raise exception '제출하지 않은 응시에 점수를 넣을 수 없습니다.';
  end if;

  -- 공고 2.2절 8번: 이탈 횟수는 줄어들 수 없다
  if new.leave_count < old.leave_count then
    raise exception '이탈 횟수는 줄어들 수 없습니다. (공고 2.2절 8번)';
  end if;
  if new.leave_count > old.leave_count + 1 then
    raise exception '이탈 횟수는 한 번에 1씩만 늘릴 수 있습니다.';
  end if;

  return new;
end $$;

drop trigger if exists qz_attempts_update_guard_t on qz_attempts;
create trigger qz_attempts_update_guard_t before update on qz_attempts
  for each row execute function qz_attempts_update_guard();

-- 3.5 답안: 제출 전에만 넣을 수 있고, 넣은 뒤에는 고치거나 지울 수 없다 (공고 2.2절 4번)
create or replace function qz_responses_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare a qz_attempts%rowtype;
begin
  if TG_OP <> 'INSERT' then
    raise exception '제출한 답안은 고치거나 지울 수 없습니다. (공고 2.2절 4번)';
  end if;
  select * into a from qz_attempts where id = new.attempt_id;
  if a.id is null then
    raise exception '응시를 찾을 수 없습니다.';
  end if;
  if a.submitted_at is not null then
    raise exception '이미 제출한 응시입니다. (공고 2.2절 4번)';
  end if;
  -- 그 대회의 문항인지 확인
  if not exists (
    select 1 from qz_questions q
     where q.id = new.question_id and q.contest_id = a.contest_id and q.approved
  ) then
    raise exception '이 대회의 승인된 문항이 아닙니다.';
  end if;
  return new;
end $$;

drop trigger if exists qz_responses_guard_t on qz_responses;
create trigger qz_responses_guard_t
  before insert or update or delete on qz_responses
  for each row execute function qz_responses_guard();

-- ---------------------------------------------------------------------
-- 4. 순위표 뷰 (공고 2.3절 4번)
--    외부인도 봐야 하므로 정의자 권한 뷰로 만들고 안전한 열만 내보낸다.
--    이메일과 player_id는 넣지 않는다.
-- ---------------------------------------------------------------------

drop view if exists qz_leaderboard;
create view qz_leaderboard with (security_invoker = false) as
select
  t.contest_id,
  t.display_name,
  t.score,
  t.elapsed_sec,
  rank() over (partition by t.contest_id order by t.score desc, t.elapsed_sec asc) as rank
from (
  select a.contest_id,
         p.display_name,
         a.score,
         floor(extract(epoch from (a.submitted_at - a.started_at)))::int as elapsed_sec
  from qz_attempts a
  join qz_profiles p on p.user_id = a.player_id
  where a.submitted_at is not null
    and a.score is not null
    -- 공고 2.3절 4번: 제한 시간 안에 제출한 응시만. 지각·미제출 제외.
    and (a.submitted_at - a.started_at) <= interval '300 seconds'
) t;
comment on view qz_leaderboard is
  '순위표. 지각·미제출 제외, 이메일 비노출. rank()라서 동순위 뒤가 건너뛴다(1,1,3).';

-- ---------------------------------------------------------------------
-- 5. RLS 켜기
-- ---------------------------------------------------------------------

alter table qz_profiles  enable row level security;
alter table qz_contests  enable row level security;
alter table qz_sources   enable row level security;
alter table qz_questions enable row level security;
alter table qz_attempts  enable row level security;
alter table qz_responses enable row level security;

-- ---------------------------------------------------------------------
-- 6. 테이블·열 권한
--    권한은 RLS보다 먼저 검사된다. 전부 회수하고 필요한 것만 준다.
-- ---------------------------------------------------------------------

revoke all on qz_profiles, qz_contests, qz_sources,
              qz_questions, qz_attempts, qz_responses
  from anon, authenticated;
revoke all on qz_leaderboard from anon, authenticated;

-- qz_profiles: 자기 행을 만들고 읽을 수만 있다. UPDATE 권한이 없으므로 역할을 바꿀 길이 없다.
grant select (user_id, display_name, role) on qz_profiles to authenticated;
grant insert (user_id, display_name, role) on qz_profiles to authenticated;

-- qz_contests: 외부인도 목록을 본다 (공고 2.1절)
grant select (id, setter_id, title, starts_at, ends_at, created_at)
  on qz_contests to anon, authenticated;
grant insert on qz_contests to authenticated;
grant update (title, starts_at, ends_at) on qz_contests to authenticated;

-- qz_sources: 자료는 출제자만. anon에는 아무 권한도 주지 않는다.
grant select, insert, update on qz_sources to authenticated;

-- qz_questions: correct_choice 는 일부러 뺀다.
--   RLS는 행 단위라 '정답 열만 숨기기'를 못 한다. 열 권한이 맞는 도구다.
grant select (id, contest_id, body, choices, approved,
              criterion, evidence, evidence_source, origin, created_at)
  on qz_questions to anon, authenticated;
grant insert on qz_questions to authenticated;
grant update (body, choices, correct_choice, approved,
              criterion, evidence, evidence_source)
  on qz_questions to authenticated;

-- qz_attempts: 읽기와 이탈 횟수만. score·submitted_at 은 클라이언트가 못 쓴다.
grant select (id, contest_id, player_id, started_at, submitted_at,
              score, leave_count, late)
  on qz_attempts to authenticated;
grant update (leave_count) on qz_attempts to authenticated;

-- qz_responses: 읽기만. 쓰기·고치기·지우기 권한이 없다 (공고 2.2절 4번)
grant select on qz_responses to authenticated;

-- 순위표는 외부인도 본다
grant select on qz_leaderboard to anon, authenticated;

-- service_role: 서버 라우트 전용 열쇠다 (강의 7장 방식).
--   브라우저에는 절대 내려가지 않고 Vercel 환경 변수에만 둔다.
--   RLS는 건너뛰지만 테이블 권한은 건너뛰지 않으므로 여기서 따로 주어야 한다.
--   이것을 빠뜨렸더니 출제자 화면이 자료·문항을 읽지 못했다.
--   (2026-12-10에 찾아 고침, docs/TEST-LOG.md 참고)
grant select, insert, update, delete on
  qz_profiles, qz_contests, qz_sources, qz_questions, qz_attempts, qz_responses
  to service_role;
grant select on qz_leaderboard to service_role;

-- ---------------------------------------------------------------------
-- 7. RLS 정책
-- ---------------------------------------------------------------------

-- qz_profiles ---------------------------------------------------------
drop policy if exists qz_profiles_select_own on qz_profiles;
create policy qz_profiles_select_own on qz_profiles
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists qz_profiles_insert_own on qz_profiles;
create policy qz_profiles_insert_own on qz_profiles
  for insert to authenticated
  with check (user_id = auth.uid() and role in ('setter', 'player'));

-- qz_contests ---------------------------------------------------------
-- 공고 2.1절: 외부인도 대회 목록과 대회 화면을 본다
drop policy if exists qz_contests_select_all on qz_contests;
create policy qz_contests_select_all on qz_contests
  for select to anon, authenticated
  using (true);

-- 공고 2.2절 1번·3번: 출제자만, 시작 시각은 지금 이후
drop policy if exists qz_contests_insert_setter on qz_contests;
create policy qz_contests_insert_setter on qz_contests
  for insert to authenticated
  with check (
    setter_id = auth.uid()
    and qz_my_role() = 'setter'
    and starts_at > now()
  );

-- 공고 2.2절 3번: 시작 시각이 지나면 못 고친다
drop policy if exists qz_contests_update_setter on qz_contests;
create policy qz_contests_update_setter on qz_contests
  for update to authenticated
  using (setter_id = auth.uid() and now() < starts_at)
  with check (setter_id = auth.uid() and starts_at > now());

-- qz_sources ----------------------------------------------------------
drop policy if exists qz_sources_setter_select on qz_sources;
create policy qz_sources_setter_select on qz_sources
  for select to authenticated
  using (qz_is_setter_of(contest_id));

drop policy if exists qz_sources_setter_insert on qz_sources;
create policy qz_sources_setter_insert on qz_sources
  for insert to authenticated
  with check (qz_is_setter_of(contest_id));

drop policy if exists qz_sources_setter_update on qz_sources;
create policy qz_sources_setter_update on qz_sources
  for update to authenticated
  using (qz_is_setter_of(contest_id))
  with check (qz_is_setter_of(contest_id));

-- qz_questions --------------------------------------------------------
-- 출제자는 늘 본다. 그 밖에는 정답 공개 시각이 지난 승인 문항만 본다.
-- (공개 전에 통째로 읽어 미리 검색하는 것을 막는다 — 공고 1.2절 "앱의 허점을 이용한 조작")
drop policy if exists qz_questions_select on qz_questions;
create policy qz_questions_select on qz_questions
  for select to anon, authenticated
  using (
    qz_is_setter_of(contest_id)
    or (approved and qz_revealed(contest_id))
  );

drop policy if exists qz_questions_insert_setter on qz_questions;
create policy qz_questions_insert_setter on qz_questions
  for insert to authenticated
  with check (qz_is_setter_of(contest_id));

drop policy if exists qz_questions_update_setter on qz_questions;
create policy qz_questions_update_setter on qz_questions
  for update to authenticated
  using (qz_is_setter_of(contest_id))
  with check (qz_is_setter_of(contest_id));

-- qz_attempts ---------------------------------------------------------
-- 본인 또는 그 대회 출제자(감독자)만 본다. 출제자는 이탈 횟수를 봐야 한다(공고 2.2절 8번).
drop policy if exists qz_attempts_select on qz_attempts;
create policy qz_attempts_select on qz_attempts
  for select to authenticated
  using (player_id = auth.uid() or qz_is_setter_of(contest_id));

-- 이탈 횟수만 올릴 수 있다. 제출 전에만.
drop policy if exists qz_attempts_update_own on qz_attempts;
create policy qz_attempts_update_own on qz_attempts
  for update to authenticated
  using (player_id = auth.uid() and submitted_at is null)
  with check (player_id = auth.uid());

-- INSERT 정책을 두지 않는다 → 클라이언트가 직접 응시를 만들 수 없다.
-- 응시 시작은 서버 라우트가 하고, 조건은 qz_attempts_insert_guard 트리거가 다시 본다.

-- qz_responses --------------------------------------------------------
-- 공고 2.3절 3번: 자기 답안만 본다. 남의 답안은 공개 시각 뒤에도 못 본다.
drop policy if exists qz_responses_select_own on qz_responses;
create policy qz_responses_select_own on qz_responses
  for select to authenticated
  using (exists (
    select 1 from qz_attempts a
     where a.id = attempt_id and a.player_id = auth.uid()
  ));

-- INSERT/UPDATE/DELETE 정책을 두지 않는다 → 답안을 고칠 길이 없다.

-- ---------------------------------------------------------------------
-- 8. 제출 함수 (공고 2.2절 5번·6번)
--
--    제출을 DB 함수로 두는 까닭:
--     - 제출 시각을 DB의 now()로 못 박는다. 클라이언트도 앱 서버도 못 끼어든다.
--     - 고른 답을 섞기 전 번호로 되돌리고 채점하는 일이 한 트랜잭션 안에서 끝난다.
--     - security definer 라서 응시자가 읽을 수 없는 correct_choice 를 쓸 수 있다.
--    auth.uid()로 본인 확인을 하므로 반드시 사용자 토큰으로 불러야 한다.
-- ---------------------------------------------------------------------

create or replace function qz_submit_attempt(p_attempt uuid, p_answers jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a         qz_attempts%rowtype;
  v_now     timestamptz := now();
  v_late    boolean;
  v_score   int := 0;
  v_elapsed int;
  r         record;
  v_shown   int;
  v_orig    int;
begin
  select * into a from qz_attempts where id = p_attempt for update;
  if a.id is null then
    raise exception '응시를 찾을 수 없습니다.';
  end if;
  if a.player_id is distinct from auth.uid() then
    raise exception '남의 응시는 제출할 수 없습니다.';
  end if;
  -- 공고 2.2절 4번: 제출한 답안은 고칠 수 없다
  if a.submitted_at is not null then
    raise exception '이미 제출한 응시입니다. (공고 2.2절 4번)';
  end if;

  v_elapsed := floor(extract(epoch from (v_now - a.started_at)))::int;
  -- 공고 2.2절 5번: 제한 시간 300초. 넘겨도 접수하되 지각으로 기록한다.
  v_late := (v_now - a.started_at) > interval '300 seconds';

  for r in
    select q.id as qid, q.correct_choice
      from qz_questions q
     where q.contest_id = a.contest_id and q.approved
  loop
    v_shown := nullif(p_answers ->> r.qid::text, '')::int;
    if v_shown is not null and v_shown between 1 and 4 then
      -- 화면에서 고른 자리를 섞기 전 번호로 되돌린다 (공고 2.7.3항)
      v_orig := ((a.choice_order -> r.qid::text) ->> (v_shown - 1))::int;
      if v_orig is not null then
        insert into qz_responses (attempt_id, question_id, choice)
        values (a.id, r.qid, v_orig)
        on conflict (attempt_id, question_id) do nothing;
        if v_orig = r.correct_choice then
          v_score := v_score + 1;
        end if;
      end if;
    end if;
  end loop;

  -- 공고 2.2절 5번: 지각 제출은 0점
  if v_late then
    v_score := 0;
  end if;

  update qz_attempts set submitted_at = v_now, score = v_score where id = a.id;

  return jsonb_build_object('score', v_score, 'late', v_late, 'elapsed_sec', v_elapsed);
end $$;

revoke all on function qz_submit_attempt(uuid, jsonb) from public, anon;
grant execute on function qz_submit_attempt(uuid, jsonb) to authenticated;

-- 도우미 함수는 정책 안에서만 쓰면 되지만, 정책이 평가될 때 실행 권한이 필요하다.
grant execute on function qz_my_role() to anon, authenticated;
grant execute on function qz_is_setter_of(uuid) to anon, authenticated;
grant execute on function qz_revealed(uuid) to anon, authenticated;
grant execute on function qz_norm(text) to anon, authenticated;

-- 서버 라우트도 같은 함수를 쓴다
grant execute on function qz_submit_attempt(uuid, jsonb) to service_role;
grant execute on function qz_my_role() to service_role;
grant execute on function qz_is_setter_of(uuid) to service_role;
grant execute on function qz_revealed(uuid) to service_role;
grant execute on function qz_norm(text) to service_role;

-- 트리거 함수는 트리거가 부를 때 실행 권한을 보지 않는다.
-- 따라서 PUBLIC 에 남아 있던 기본 실행 권한을 회수한다. (마이그레이션 qz_07_tighten_function_privileges)
revoke all on function qz_profiles_guard()        from public, anon, authenticated;
revoke all on function qz_questions_guard()       from public, anon, authenticated;
revoke all on function qz_responses_guard()       from public, anon, authenticated;
revoke all on function qz_attempts_insert_guard() from public, anon, authenticated;
revoke all on function qz_attempts_update_guard() from public, anon, authenticated;

-- search_path 를 고정해 함수 해석이 호출자의 search_path 에 흔들리지 않게 한다.
alter function qz_norm(text) set search_path = public, pg_temp;
