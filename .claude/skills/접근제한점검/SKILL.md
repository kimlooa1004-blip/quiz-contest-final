---
name: 접근제한점검
description: RLS 정책과 테이블 권한이 실제로 요청을 막는지 PostgREST에 직접 요청을 보내 확인한다. 스키마나 정책을 바꾼 뒤에 쓴다.
---

# 접근 제한 점검 절차

정책을 읽어 보는 것은 증거가 아니다. **요청을 보내 돌아온 응답**이 증거다.

## 1. 현재 상태 내보내기

Supabase MCP로 아래를 확인하고 결과를 그대로 남긴다.

```sql
-- RLS가 켜져 있는가
select relname, relrowsecurity, relforcerowsecurity
from pg_class where relname like 'qz_%';

-- 정책 목록
select schemaname, tablename, policyname, cmd, roles, qual, with_check
from pg_policies where tablename like 'qz_%' order by tablename, cmd;

-- 테이블·열 권한
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_name like 'qz_%' and grantee in ('anon','authenticated');

select table_name, column_name, grantee, privilege_type
from information_schema.column_privileges
where table_name like 'qz_%' and grantee in ('anon','authenticated')
order by table_name, column_name;
```

## 2. 로그인하지 않은 상태로 직접 요청

`$URL`은 Supabase 프로젝트 주소, `$ANON`은 publishable 키다. 셸 변수로만 쓰고 파일에 적지 않는다.

```bash
# 정답이 새는가 — 빈 배열이거나 오류여야 한다
curl -s "$URL/rest/v1/qz_questions?select=correct_choice" -H "apikey: $ANON" | head -c 300; echo
# 응시 기록이 새는가
curl -s "$URL/rest/v1/qz_attempts?select=*" -H "apikey: $ANON" | head -c 300; echo
# 남의 답안이 새는가
curl -s "$URL/rest/v1/qz_responses?select=*" -H "apikey: $ANON" | head -c 300; echo
# 프로필이 통째로 새는가 (이메일·역할)
curl -s "$URL/rest/v1/qz_profiles?select=*" -H "apikey: $ANON" | head -c 300; echo
# 대회 목록은 보여야 한다 (외부인 허용)
curl -s "$URL/rest/v1/qz_contests?select=id,title,starts_at,ends_at" -H "apikey: $ANON" | head -c 300; echo
```

## 3. 응시자로 로그인해 직접 요청

```bash
TOKEN=$(curl -s "$URL/auth/v1/token?grant_type=password" -H "apikey: $ANON" \
  -H 'Content-Type: application/json' \
  --form-string x=y >/dev/null 2>&1; echo)   # 실제로는 JSON 본문으로 보낸다
AUTH=(-H "apikey: $ANON" -H "Authorization: Bearer $TOKEN")
```

응시자 토큰으로 아래가 **전부 막혀야** 한다.

| 시도 | 기대 |
|---|---|
| `qz_questions?select=correct_choice` (공개 시각 전) | 열 권한 없음 오류 |
| `qz_profiles` PATCH로 `role`을 setter로 | 막힘 |
| `qz_attempts` PATCH로 `score` 올리기 | 막힘 |
| 남의 `attempt_id`로 `qz_responses` 조회 | 빈 배열 |
| 제출한 응시의 `qz_responses` PATCH | 막힘 |
| `qz_attempts` POST로 같은 대회에 두 번째 응시 | 유니크 제약 위반 |
| `qz_questions` PATCH로 `approved=true` (승인 조건 안 맞는 초안) | 트리거가 막음 |
| `qz_contests` PATCH로 시작 시각 지난 대회의 `ends_at` 바꾸기 | 막힘 |

## 4. 결과 적기

시도마다 **보낸 요청과 돌아온 응답을 그대로** 남긴다.
막혔으면 어떤 오류로 막혔는지(권한 오류인지 빈 결과인지) 구분해 적는다.
**보내지 않은 요청을 막혔다고 적지 않는다.**
