# Done Tasks

완료된 작업 이력을 기록합니다.
세션 종료 시 수행한 작업을 여기에 추가하세요.

<!-- 아래 템플릿을 복사하여 새 항목을 추가하세요 -->

## 2026-05-12 — pi-guide.html 섹션 1-5 추가 (세션 재개 진입점)
- **Files**: `pi-guide.html` (섹션 1-5 신설)
- **Summary**: 신규 사용자가 "이전 세션에 어떻게 돌아가나요?"를 별도로 물어봐야 했던 구조적 갭 수정. 섹션 1 빠른 시작에 1-5 "다음에 다시 시작할 때" 서브섹션 추가. `pi -c` / `pi -r` / `pi --session <id>` 3가지 방법 표로 정리, resume-handler 훅 자동 주입 설명, 세션 저장 경로(`~/.pi/agent/sessions/`) 명시. `--fork` / `--session-dir`은 이미 5-1 CLI 옵션 표에 있음을 확인.
- **Learnings**: LRN-20260512-003 (병렬 분업 사용자 여정 단절 — 섹션 1 fresh-start only 구조가 원인), LRN-20260512-004 (리터럴 대응의 한계)
- **Blockers**: 없음

## 2026-05-12 — pi-guide.html 인터랙티브 명령어 개선 + 반성 규칙 업데이트
- **Files**: `pi-guide.html` (섹션 1-4, 5-3, 5-3b 수정), `.learnings/LEARNINGS.md` (LRN-003, 004 추가), `.claude/skills/dispatching-parallel-agents/SKILL.md` (Gotchas 섹션 추가), `proposals/claude-md-update-2026-05-12.md` (신규)
- **Summary**: (1) pi-guide.html 인터랙티브 명령어 섹션을 "CC 유사(sky색)" / "Pi 고유(mauve색)" 배지로 분류·재작성. 섹션 5-3b 키보드 단축키 표 신설. (2) LRN-20260512-003(병렬 분업 사용자 여정 단절), LRN-20260512-004(리터럴 대응의 한계) 기록. (3) CLAUDE.md·.claude/rules/ 직접 편집이 권한으로 차단되어 proposals/ 제안서로 대체.
- **Learnings**: LRN-20260512-003, LRN-20260512-004
- **Blockers**: `settings.json permissions.deny`가 `Edit(CLAUDE.md)` 및 `Edit(.claude/rules/**)` 차단 → proposals/ 워크플로우 사용

## 2026-05-12 — Pi 사용자 가이드 HTML 작성 (Wave 1–3)
- **Files**: `$HOME/pi-workspace/pi-guide.html` (94KB, 단일 자급자족 파일), `/tmp/pi-guide-research-A.md`, `/tmp/pi-guide-research-B.md`, `/tmp/pi-guide-section-1-2.html`, `/tmp/pi-guide-section-3-4.html`, `/tmp/pi-guide-section-5-6.html`, `docs/plans/2026-05-12-pi-guide-html.md`
- **Summary**: Claude Code 숙련자·Pi 초보 사용자를 위한 한국어 HTML 가이드 완성. Wave 1 (병렬 2 에이전트: Pi 웹 조사 + 로컬 파일 분석), Wave 2 (병렬 3 에이전트: 섹션 1-2, 3-4, 5-6 초안), Wave 3 (메인: 단일 HTML 조합). Catppuccin Mocha 다크 테마, 사이드바 네비게이션, 코드 복사 버튼, 아코디언, 6개 섹션(빠른시작/핵심개념/우리환경/실전예시/레퍼런스/주의사항).
- **Learnings**: `id="code-list-models"` 중복 ID 버그 → 섹션 1-2 쪽을 `code-list-models-s2`로 rename. div-based + native details 두 아코디언 패턴 공존 처리.

## 2026-05-12 — pi-claude-parity 통합 테스트 전체 완료 (Wave 0–5)
- **Files**: `.verification-results/FINAL.md`, `.verification-results/INDEX.md`, `.verification-results/` 30개 파일, `.learnings/LEARNINGS.md`
- **Summary**: pi-claude-parity-enforcer 9개 훅 전체 통합 테스트 완료. 29/29 시나리오 PASS, 단위 테스트 160/160 통과. 병렬 에이전트 6개 (Wave 1 A+B, Wave 2 C+D, Wave 4 E+F), 순차 에이전트 1개 (Wave 3) 활용.
- **Learnings**: LRN-20260512-001 (printf 선행 `-`), LRN-20260512-002 (search-policy 실제 동작)

## 2026-05-12 — pi-claude-parity 통합 테스트 Wave 0 Pre-flight
- **Files**: `.verification-results/_lib.sh`, `.verification-results/INDEX.md`, `.pi-lifeline.before-verification/` (백업)
- **Summary**: 통합 테스트 Wave 0 완료. 모델 검증 (glm-4.5-air 기본 ✅, glm-4.7 override ✅), lifeline 백업, _lib.sh 생성 및 smoke test 통과. Wave 1 Agent A (search-policy), Agent B (lifeline-injector + mcp-health) 병렬 dispatch — 실행 중.
- **Learnings**: LRN-20260512-001 (printf 선행 `-` 오류)
<!--
## YYYY-MM-DD HH:MM — [작업 제목]
- **Files**: [수정한 파일 목록]
- **Summary**: [작업 요약]
- **Learnings**: [관련 LRN/ERR ID 또는 "없음"]
-->
