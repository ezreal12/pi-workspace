# proposals/ — Self-Improvement Channel

harness-auditor agent가 CLAUDE.md/rules 개선 제안을 작성하는 위치.
**AI는 이 디렉토리에만 write 가능하며, CLAUDE.md/rules는 직접 수정 불가** (block-claude-md-auto-edit.sh가 차단).

## 파일 네이밍
`claude-md-update-<YYYY-MM-DD>.md` — 날짜별 제안

## 승격 흐름 (v2 §14)
1. harness-auditor가 observations/에서 3회 이상 패턴 감지
2. 제안을 proposals/에 Write
3. 인간 리뷰
4. 인간이 수용 → CLAUDE.md 또는 rules/에 반영 + `<!-- obs: <id> -->` 주석
5. proposals/ 파일은 history/ 로 이동 (또는 git log로 추적)
