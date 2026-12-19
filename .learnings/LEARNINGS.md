# Learning Log

에이전트 사용 중 발견한 노하우와 비직관적 해결책을 기록합니다.

<!-- 아래 템플릿을 복사하여 새 항목을 추가하세요 -->

## LRN-20260512-004
- **Area**: dx
- **Learning**: 개선 요청에 **리터럴하게만 응답하면 더 큰 gap을 놓친다**. "인터랙티브 명령어 설명이 부족하다"는 요청에 배지 분류·설명 강화만 했지만, 실제 더 큰 문제인 CLI 세션 재개 방법(`pi -c` / `pi -r` / `pi --session`) 전체 누락은 발견하지 못했다. 개선 요청 = 그 영역만 고치라는 뜻이 아니라, "이 근방이 문제"라는 신호다.
- **Context**: pi-guide.html 인터랙티브 명령어 개선 요청 후 사용자가 "이전 세션에 어떻게 돌아가나요?"라는 기초 질문을 별도로 물어봐야 했음 (2026-05-12)
- **Action**: 개선 요청을 받으면 요청 영역 수정 + **인접 영역 gap 스캔**을 함께 수행한다. "요청한 것을 고쳤는데 사용자가 더 근본적인 문제를 발견"하는 패턴이 나오면, 리터럴 대응이 부족했다는 신호.
- **See Also**: LRN-20260512-003

## LRN-20260512-003
- **Area**: arch
- **Learning**: 병렬 에이전트로 문서 섹션을 분업 작성하면 **사용자 여정이 단절된다**. 각 에이전트가 자기 섹션만 책임지므로 "섹션 1을 읽은 사용자가 다음으로 궁금해할 것"을 아무도 책임지지 않는 빈 공간이 생긴다. Wave N 조합 에이전트가 기계적으로 섹션을 붙이는 것은 이 문제를 해결하지 않는다. 세션 재개 방법(`pi -c` 등)이 섹션 4·5에 분산되어 있었지만 섹션 1 "빠른 시작" 이후 흐름에서 완결된 답이 없었던 것이 대표 사례.
- **Context**: pi-guide.html Wave 2 병렬 3-에이전트 작성 + Wave 3 조합 완료 후, "이전 세션에 어떻게 돌아가나요?"라는 신규 사용자의 2번째 질문에 가이드가 답하지 못함 (2026-05-12)
- **Action**: 병렬 에이전트 문서 작성 완료 후 **사용자 여정 검증** 필수 수행: (1) "처음 접한 사용자가 가장 먼저 묻는 Top 5 질문"을 나열하고 (2) 각 질문에 대한 완결된 답이 가이드 한 곳에서 찾아지는지 확인한다. 답이 분산되어 있으면 단일 진입점 섹션을 추가한다.
- **See Also**: LRN-20260512-004

## LRN-20260512-002
- **Area**: arch
- **Learning**: `search-policy` 훅은 WebSearch/WebFetch 차단이 아니라 **Bash 도구에서 grep/rg/awk/sed 정규식 검색 명령 차단**이다. Pi는 브라우저가 아닌 터미널 에이전트이므로 "web search policy"가 아닌 "code search parity enforcer"가 정확한 설명. `rg --literal`(`rg -F`)은 허용됨.
- **Context**: 2026-05-12 통합 테스트 중 Agent A가 실제 코드를 분석해 재설계하면서 발견
- **Action**: 설계 문서(docs/design/2026-05-09-pi-claude-parity-verification.md) 및 README 수정 권장
- **See Also**: S1.1–S1.7 보고서, S9.1 보고서

## LRN-20260512-001
- **Area**: dx
- **Learning**: bash `printf` 명령에서 포맷 문자열이 `-`로 시작하면 옵션 플래그로 해석되어 에러 발생. `printf '- **%s**: %s\n' key val` → `"invalid option"`. `echo "- **${key}**: ${val}"` 또는 `printf '%s\n' "- **key**: val"` 사용 필요.
- **Context**: `.verification-results/_lib.sh`의 `report_kv` 함수 작성 중 발생 (2026-05-12 통합 테스트)
- **Action**: bash 스크립트에서 `-`로 시작하는 텍스트 출력 시 항상 `echo` 사용
- **See Also**: 없음
<!--
## LRN-YYYYMMDD-XXX
- **Area**: [build|arch|perf|test|dx|other]
- **Learning**: [무엇을 배웠는가]
- **Context**: [어떤 상황에서 발견했는가]
- **Action**: [앞으로 어떻게 적용할 것인가]
- **See Also**: [관련 ERR/LRN ID]
-->
