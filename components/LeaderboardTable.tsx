/** 순위표 (공고 2.3절 4번, 2.6.8항)
 *  rank / score / elapsed 에는 숫자만 쓴다. 이메일은 보이지 않는다. */
export type LbRow = {
  rank: number; display_name: string; score: number; elapsed_sec: number;
};

export default function LeaderboardTable({ rows }: { rows: LbRow[] }) {
  if (rows.length === 0) {
    return <p className="muted">제한 시간 안에 제출한 응시가 아직 없습니다.</p>;
  }
  return (
    <table>
      <thead>
        <tr>
          <th style={{ width: 60 }}>순위</th>
          <th>이름</th>
          <th style={{ width: 80 }}>점수</th>
          <th style={{ width: 140 }}>걸린 시간(초)</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr data-testid="leaderboard-row" key={`${r.display_name}-${i}`}>
            <td data-testid="rank">{r.rank}</td>
            <td data-testid="name">{r.display_name}</td>
            <td data-testid="score">{r.score}</td>
            <td data-testid="elapsed">{r.elapsed_sec}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
