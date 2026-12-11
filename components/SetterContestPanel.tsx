'use client';
/** 출제자가 보는 대회 화면 부분 (공고 2.6.4항, 2.6.5항)
 *
 *  12/04 보완: 초안 카드 안에 본문을 '글자로' 보이고 같은 카드에 question-approve 를 둔다.
 *             한 카드 안에 다른 초안의 본문을 두지 않는다. */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Result from '@/components/Result';

export type QuestionRow = {
  id: string;
  body: string;
  choices: string[];
  correct_choice: number;
  approved: boolean;
  criterion: string;
  evidence: string;
  evidence_source: string;
  origin: 'manual' | 'ai';
  created_at: string;
};

export default function SetterContestPanel({
  contestId, initialSource, questions, locked,
}: {
  contestId: string;
  initialSource: string;
  questions: QuestionRow[];
  locked: boolean;
}) {
  const [source, setSource] = useState(initialSource);
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  /** 화면에 그리는 문항 목록.
   *
   *  서버가 내려준 `questions` 로 시작하지만, 저장·승인이 성공하면 서버를 기다리지 않고
   *  여기부터 먼저 고친다. `router.refresh()` 가 무료 요금제에서 5초보다 오래 걸릴 때가
   *  있어, 승인한 문항에 question-approve 가 잠시 남는 일을 없애기 위함이다.
   *  (공고 2.6.5항: question-approve 는 승인한 문항에 두지 말아야 함)
   *
   *  서버 자료가 새로 오면 그것이 최종이므로 그대로 따른다. */
  const [rows, setRows] = useState<QuestionRow[]>(questions);
  useEffect(() => { setRows(questions); }, [questions]);

  const drafts = rows.filter((q) => !q.approved);
  const approved = rows.filter((q) => q.approved);

  async function post(url: string, body: unknown): Promise<Record<string, unknown> | null> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setResult(`막힘: ${json.error ?? '요청이 처리되지 않았습니다.'}`);
      return null;
    }
    return json;
  }

  async function onSaveSource() {
    setBusy(true); setResult('');
    const r = await post('/api/sources', { contest_id: contestId, text: source });
    if (r) { setResult('자료를 저장했습니다.'); router.refresh(); }
    setBusy(false);
  }

  async function onAiDraft() {
    setBusy(true); setResult('');
    const res = await fetch('/api/ai-draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contest_id: contestId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      // 공고 2.6.4항: 실패하면 result 에 「실패」를 보이고 손으로 넣는 칸을 안내한다
      setResult(
        `실패: AI 초안을 만들지 못했습니다(${json.error ?? '알 수 없는 까닭'}). ` +
        '아래 「문항 넣기」 칸에 본문·선택지·정답·판단 기준·근거 문장·근거의 출처를 ' +
        '직접 적어 저장하면 초안으로 등록됩니다.',
      );
    } else {
      setResult(`초안 ${json.count ?? 0}개를 만들었습니다. 아래에서 확인하고 승인하세요.`);
      // 서버가 함께 돌려준 초안을 바로 그린다
      const made = Array.isArray(json.questions) ? (json.questions as QuestionRow[]) : [];
      if (made.length > 0) {
        setRows((prev) => [
          ...prev,
          ...made.map((d) => ({
            ...d,
            approved: false,
            criterion: d.criterion ?? '',
            evidence: d.evidence ?? '',
            evidence_source: d.evidence_source ?? '',
            origin: 'ai' as const,
            created_at: new Date().toISOString(),
          })),
        ]);
      }
      router.refresh();
    }
    setBusy(false);
  }

  async function onSaveQuestion(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const sent = {
      contest_id: contestId,
      body: String(fd.get('body') ?? ''),
      choices: [1, 2, 3, 4].map((n) => String(fd.get(`choice${n}`) ?? '')),
      correct_choice: Number(fd.get('correct') ?? 0),
      criterion: String(fd.get('criterion') ?? ''),
      evidence: String(fd.get('evidence') ?? ''),
      evidence_source: String(fd.get('evidence_source') ?? ''),
    };
    setBusy(true); setResult('');
    const r = await post('/api/questions', sent);
    if (r) {
      form.reset();
      setResult('초안으로 저장했습니다. 아래에서 승인하세요.');
      // 저장이 끝났으므로 서버를 기다리지 않고 초안 카드를 바로 그린다
      if (typeof r.id === 'string') {
        setRows((prev) => [
          ...prev,
          {
            id: r.id as string,
            body: sent.body,
            choices: sent.choices,
            correct_choice: sent.correct_choice,
            approved: false,
            criterion: sent.criterion,
            evidence: sent.evidence,
            evidence_source: sent.evidence_source,
            origin: 'manual',
            created_at: new Date().toISOString(),
          },
        ]);
      }
      router.refresh();
    }
    setBusy(false);
  }

  async function onApprove(questionId: string) {
    setBusy(true); setResult('');
    const r = await post('/api/questions/approve', { question_id: questionId });
    if (r) {
      setResult('승인했습니다.');
      // 승인이 끝났으므로 서버를 기다리지 않고 「승인한 문항」으로 옮긴다.
      // 이 문항의 question-approve 가 화면에서 바로 사라진다. (공고 2.6.5항)
      setRows((prev) => prev.map((q) => (q.id === questionId ? { ...q, approved: true } : q)));
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <>
      {locked && (
        <div className="card">
          <p className="err" style={{ margin: 0 }}>
            대회가 시작되어 문항·정답·시각을 고칠 수 없습니다. 추가·삭제·승인·승인 취소도 막힙니다.
            (공고 2.2절 3번)
          </p>
        </div>
      )}

      <div className="card">
        <h3>대회의 자료</h3>
        <p className="muted">
          AI 초안과 승인 심사에 쓰입니다. 근거 문장은 이 자료 안에 그대로 있어야 승인됩니다.
        </p>
        <textarea
          data-testid="source-text" value={source} disabled={locked}
          onChange={(e) => setSource(e.target.value)}
          placeholder="문항을 뽑을 자료를 붙여 넣으세요."
        />
        <div className="row" style={{ marginTop: 10 }}>
          <button data-testid="source-save" type="button" onClick={onSaveSource} disabled={busy || locked}>
            자료 저장
          </button>
          <button data-testid="ai-draft" type="button" onClick={onAiDraft} disabled={busy || locked}>
            AI로 문항 초안 만들기
          </button>
        </div>
      </div>

      <div className="card">
        <h3>문항 넣기</h3>
        <form onSubmit={onSaveQuestion}>
          <label htmlFor="question-body">본문</label>
          <textarea id="question-body" data-testid="question-body" name="body" required disabled={locked || busy} />

          <label htmlFor="question-choice-1">선택지 1</label>
          <input id="question-choice-1" data-testid="question-choice-1"
                 name="choice1" type="text" required disabled={locked || busy} />

          <label htmlFor="question-choice-2">선택지 2</label>
          <input id="question-choice-2" data-testid="question-choice-2"
                 name="choice2" type="text" required disabled={locked || busy} />

          <label htmlFor="question-choice-3">선택지 3</label>
          <input id="question-choice-3" data-testid="question-choice-3"
                 name="choice3" type="text" required disabled={locked || busy} />

          <label htmlFor="question-choice-4">선택지 4</label>
          <input id="question-choice-4" data-testid="question-choice-4"
                 name="choice4" type="text" required disabled={locked || busy} />

          <label htmlFor="question-correct">정답 (선택지 번호 1~4)</label>
          <input
            id="question-correct" data-testid="question-correct" name="correct"
            type="number" min={1} max={4} step={1} required disabled={locked || busy}
          />

          <label htmlFor="question-criterion">판단 기준</label>
          <input
            id="question-criterion" data-testid="question-criterion" name="criterion"
            type="text" disabled={locked || busy}
            placeholder="최상급 표현(가장·최초·최고·제일·최대·최소)이 있으면 반드시 적습니다."
          />

          <label htmlFor="question-evidence">근거 문장</label>
          <textarea
            id="question-evidence" data-testid="question-evidence" name="evidence" disabled={locked || busy}
            placeholder="자료에서 그대로 따온 문장"
          />

          <label htmlFor="question-evidence-source">근거의 출처</label>
          <input
            id="question-evidence-source" data-testid="question-evidence-source"
            name="evidence_source" type="text" disabled={locked || busy}
            placeholder="자료를 어디서 가져왔는지"
          />

          <div style={{ marginTop: 12 }}>
            <button data-testid="question-save" type="submit" className="primary" disabled={busy || locked}>
              저장
            </button>
          </div>
        </form>
      </div>

      <h2>초안 ({drafts.length}개)</h2>
      {drafts.length === 0 && <p className="muted">초안이 없습니다.</p>}
      {drafts.map((q) => (
        <div className="card" key={q.id}>
          <p className="muted" style={{ marginTop: 0 }}>
            {q.origin === 'ai' ? 'AI 초안' : '손으로 넣음'} · 정답 {q.correct_choice}번
          </p>
          <p style={{ fontWeight: 600 }}>{q.body}</p>
          <ol style={{ margin: '6px 0 10px', paddingLeft: 22 }}>
            {q.choices.map((ch, i) => (
              <li key={i} style={i + 1 === q.correct_choice ? { fontWeight: 600 } : undefined}>{ch}</li>
            ))}
          </ol>
          <p className="muted" style={{ margin: 0 }}>판단 기준: {q.criterion || '(없음)'}</p>
          <p className="muted" style={{ margin: 0 }}>근거 문장: {q.evidence || '(없음)'}</p>
          <p className="muted">근거의 출처: {q.evidence_source || '(없음)'}</p>
          <button data-testid="question-approve" type="button"
                  onClick={() => onApprove(q.id)} disabled={busy || locked}>
            승인
          </button>
        </div>
      ))}

      <h2>승인한 문항 ({approved.length}개)</h2>
      {approved.length === 0 && <p className="muted">승인한 문항이 없습니다. 5개 이상이어야 응시할 수 있습니다.</p>}
      {approved.map((q) => (
        <div className="card" key={q.id}>
          <p style={{ fontWeight: 600, marginTop: 0 }}>{q.body}</p>
          <ol style={{ margin: '6px 0 0', paddingLeft: 22 }}>
            {q.choices.map((ch, i) => (
              <li key={i} style={i + 1 === q.correct_choice ? { fontWeight: 600 } : undefined}>{ch}</li>
            ))}
          </ol>
        </div>
      ))}

      <p>
        <Link href={`/contests/${contestId}/attempts`}>응시 목록</Link>
      </p>

      <Result text={result} />
    </>
  );
}
