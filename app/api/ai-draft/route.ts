/** AI 문항 초안 만들기 (공고 2.5절 1번, 2.6.4항 ai-draft)
 *
 *  실패하면 그 사실을 알리고 손으로 넣는 칸을 안내한다 (강의 6장 실패 처리).
 *  어떤 까닭으로 실패하든 화면은 계속 쓸 수 있어야 한다. */
import { supabaseServer, currentProfile } from '@/lib/supabase/server';
import { bad, ok, readJson, str } from '@/lib/http';

const MODEL = process.env.OPENROUTER_MODEL ?? 'openai/gpt-4o-mini';
const TIMEOUT_MS = 25000;

type Draft = {
  body: string; choices: string[]; correct_choice: number;
  criterion: string; evidence: string; evidence_source: string;
};

function parseDrafts(text: string): Draft[] {
  // 모델이 ```json 울타리를 붙이는 경우가 흔하다
  const cleaned = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('JSON 배열을 찾지 못했습니다.');
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  if (!Array.isArray(parsed)) throw new Error('JSON 배열이 아닙니다.');

  return parsed.slice(0, 10).map((raw: Record<string, unknown>, i: number) => {
    const choices = Array.isArray(raw.choices) ? raw.choices.map((c) => String(c ?? '').trim()) : [];
    const correct = Number(raw.correct_choice);
    if (!String(raw.body ?? '').trim()) throw new Error(`${i + 1}번 초안에 본문이 없습니다.`);
    if (choices.length !== 4) throw new Error(`${i + 1}번 초안의 선택지가 4개가 아닙니다.`);
    if (!Number.isInteger(correct) || correct < 1 || correct > 4) {
      throw new Error(`${i + 1}번 초안의 정답 번호가 1~4가 아닙니다.`);
    }
    return {
      body: String(raw.body).trim().slice(0, 2000),
      choices: choices.map((c) => c.slice(0, 500)),
      correct_choice: correct,
      criterion: String(raw.criterion ?? '').trim().slice(0, 1000),
      evidence: String(raw.evidence ?? '').trim().slice(0, 2000),
      evidence_source: String(raw.evidence_source ?? '').trim().slice(0, 500),
    };
  });
}

export async function POST(req: Request) {
  const profile = await currentProfile();
  if (!profile) return bad('로그인이 필요합니다.', 401);
  if (profile.role !== 'setter') return bad('출제자만 초안을 만들 수 있습니다.', 403);

  const body = await readJson(req);
  const contestId = str(body.contest_id, 64);
  if (!contestId) return bad('대회를 찾을 수 없습니다.');

  const sb = await supabaseServer();
  const { data: src } = await sb
    .from('qz_sources').select('body').eq('contest_id', contestId).maybeSingle();
  const source = (src?.body ?? '').trim();
  if (!source) {
    return bad('먼저 자료를 넣고 저장해 주세요. 자료가 있어야 근거 문장을 뽑을 수 있습니다.');
  }

  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return bad('AI 키가 설정되지 않았습니다.', 503);

  const prompt = [
    '다음 자료만 근거로 4지선다 퀴즈 문항 5개를 만들어라.',
    '',
    '규칙:',
    '1. evidence 는 자료에 있는 문장을 **글자 그대로** 복사한다. 고치거나 줄이지 않는다.',
    '2. body 나 choices 에 「가장」「최초」「최고」「제일」「최대」「최소」가 들어가면',
    '   criterion 에 무엇으로 잰 것인지와 언제 기준인지를 적는다. 아니면 criterion 은 빈 글.',
    '3. evidence_source 는 자료를 어디서 가져왔는지 적는다. 자료에 출처가 없으면 "출제자 제공 자료".',
    '4. choices 4개는 서로 달라야 한다.',
    '5. correct_choice 는 1~4 중 정답인 선택지의 번호다.',
    '6. 실제 사람의 이름이나 학번을 쓰지 않는다.',
    '',
    'JSON 배열만 출력한다. 설명을 덧붙이지 않는다. 각 원소의 모양:',
    '{"body":"","choices":["","","",""],"correct_choice":1,"criterion":"","evidence":"","evidence_source":""}',
    '',
    '자료:',
    source.slice(0, 12000),
  ].join('\n');

  let drafts: Draft[];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.3,
        messages: [{ role: 'user', content: prompt }],
      }),
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      const detail = (await res.text()).slice(0, 200);
      return bad(`AI 호출이 실패했습니다(${res.status}). ${detail}`, 502);
    }
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return bad('AI가 빈 응답을 보냈습니다.', 502);
    }
    drafts = parseDrafts(content);
  } catch (e) {
    const reason = e instanceof Error ? e.message : '알 수 없는 까닭';
    return bad(`AI 응답을 쓸 수 없습니다: ${reason}`, 502);
  }

  if (drafts.length === 0) return bad('AI가 문항을 만들지 못했습니다.', 502);

  // 공고 2.2절 2번: AI가 만든 것도 초안으로 들어가 승인 과정을 거친다
  const { data: saved, error } = await sb
    .from('qz_questions')
    .insert(
      drafts.map((d) => ({
        contest_id: contestId,
        body: d.body,
        choices: d.choices,
        correct_choice: d.correct_choice,
        criterion: d.criterion,
        evidence: d.evidence,
        evidence_source: d.evidence_source,
        origin: 'ai' as const,
      })),
    )
    .select('id');
  if (error) return bad(`초안을 저장하지 못했습니다: ${error.message}`);

  // 화면이 서버를 한 번 더 기다리지 않고 바로 초안 카드를 그릴 수 있게 만든 문항을 함께 돌려준다
  const ids = (saved ?? []).map((r) => r.id as string);
  return ok({
    count: ids.length,
    questions: drafts.map((d, i) => ({ id: ids[i], ...d, origin: 'ai' as const })),
  });
}
