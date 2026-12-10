/** 화면 아래 커밋 번호와 제출자 (공고 2.6.9항)
 *  로그인하지 않은 첫 화면에도 보여야 하므로 최상위 layout에 둔다. */
export default function Footer() {
  const sha = (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? 'local000').slice(0, 7);
  // 학번 끝 4자리와 이름. 공고 3.2절 4번의 예외에 해당하는 유일한 실명 표기다.
  const submitter = process.env.NEXT_PUBLIC_SUBMITTER ?? '1922 김루아';
  return (
    <footer>
      <span data-testid="build-sha">{sha}</span>
      <span data-testid="submitter">{submitter}</span>
    </footer>
  );
}
