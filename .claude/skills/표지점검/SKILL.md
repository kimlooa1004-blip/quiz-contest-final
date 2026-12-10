---
name: 표지점검
description: 공고 2.6절 채점용 표지(data-testid)가 화면마다 제대로 붙어 있는지 정해진 순서로 확인한다. 화면을 새로 만들거나 고친 뒤, 그리고 배포 전에 쓴다.
---

# 표지 점검 절차

공고 3.2절 5번에 따라, 표지가 틀리면 그 뒤에 평가하는 항목이 **전부 실패**로 간주된다.
그래서 이 절차는 기능이 맞는지가 아니라 **표지가 붙어 있는지**만 기계적으로 본다.

## 1. 코드에서 전수 확인

```bash
grep -rho 'data-testid="[^"]*"' app/ components/ 2>/dev/null \
  | sed 's/data-testid="//; s/"//' | sort -u > /tmp/here.txt
cat docs/testids.txt | sort -u > /tmp/want.txt
echo "=== 공고에 없는 이름(오타 의심) ==="; comm -23 /tmp/here.txt /tmp/want.txt
echo "=== 아직 안 붙인 표지 ==="; comm -13 /tmp/here.txt /tmp/want.txt
```

`docs/testids.txt`는 공고 2.6.2~2.6.9항의 45개 이름을 한 줄에 하나씩 적어 둔 파일이다.

## 2. 화면마다 확인

Playwright MCP로 아래 화면을 열고, 각 화면에서 공고 2.6.11항 점검 코드를 실행한다.

| 화면 | 그 화면에 있어야 할 표지 |
|---|---|
| 로그인하지 않은 첫 화면 | `contest-link`, `build-sha`, `submitter`, 로그인 칸 4개, `login-github` |
| 출제자 첫 화면 | `contest-new` 또는 대회 개최 칸(`contest-title`·`contest-starts`·`contest-ends`·`contest-save`), `logout` |
| 대회 화면(출제자) | `source-text`, `source-save`, `ai-draft`, 문항 넣기 칸 7개, `question-approve`, 응시 목록 또는 그 링크 |
| 응시 목록 | `leave-count` |
| 대회 화면(응시자) | `start-attempt`, `leaderboard-link` 또는 순위표, `my-answers-link` 또는 내 답안 |
| 응시 화면 | `attempt-question`, `answer-choice`, `submit-answers`, `result` |
| 내 답안 | `my-answers`, `my-score`, `my-answer-row`, `my-choice`, (공개 뒤) `correct-choice` |
| 순위표 | `leaderboard-row`, `rank`, `name`, `score`, `elapsed` |

## 3. 12/04 보완판 배치 규칙 확인

코드를 읽는 것으로는 부족하다. **실제 화면에서** 확인한다.

1. 첫 화면 대회 목록에 시작 전·진행 중·끝난 대회가 **모두** 나오는가.
   쪽 나누기나 「더 보기」가 없는가.
2. 응시 화면에 그 응시의 문항이 **전부 한 화면에** 있는가.
   `attempt-question` 개수 == 승인 문항 수인가.
3. 각 `answer-choice`가 자기 `attempt-question` **안에** 있는가.
   ```js
   [...document.querySelectorAll('[data-testid="attempt-question"]')]
     .map(q => q.querySelectorAll('[data-testid="answer-choice"]').length)
   ```
   결과가 모두 4여야 한다.
4. 초안 카드 안에 **본문 글자**와 `question-approve`가 함께 있는가.
   본문이 `<input value="">`로만 있으면 채점 프로그램이 못 찾는다.
5. `rank`·`score`·`elapsed`의 textContent가 숫자만인가.
   ```js
   [...document.querySelectorAll('[data-testid="score"]')].map(e => e.textContent)
   ```

## 4. 결과 적기

확인한 화면과 그 화면의 콘솔 출력을 그대로 남긴다.
**열어 보지 않은 화면을 통과했다고 적지 않는다.**
