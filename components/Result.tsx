/** 결과 안내 (공고 2.6.6항 `result`)
 *  첫 낱말이 「제출」「지각」「막힘」「실패」 중 하나여야 한다.
 *  한 화면에 하나만 둔다. */
export default function Result({ text }: { text: string }) {
  const kind = text.startsWith('막힘') || text.startsWith('실패') || text.startsWith('지각')
    ? 'err' : text.startsWith('제출') ? 'ok' : '';
  return (
    <p data-testid="result" className={kind} style={{ minHeight: 2, margin: '10px 0 0' }}>
      {text}
    </p>
  );
}
