# Claude Code 에이전트 Pi 운용 가이드

이 문서는 **Claude Code 에이전트가 Pi를 서브프로세스로 실행**하여 조사·코딩·파일 작성 등의 작업을 위임하는 방법을 설명합니다.

> 전제: `~/.pi/agent/auth.json`에 z.ai API 키가 설정되어 있어야 합니다.
> 확인: `pi --provider zai --model glm-5.1 -p "hello"` 응답이 오면 준비 완료.

---

## 핵심 개념

Claude Code 에이전트(당신)는 Pi를 **Bash 도구로 서브프로세스 실행**합니다.
Pi는 자체 LLM(z.ai GLM-5.1)과 도구(read/write/edit/bash)를 갖고 있어 독립적으로 작업을 수행합니다.

```
Claude Code (에이전트)
    └─ Bash tool: pi -p "작업 지시"
           └─ Pi (GLM-5.1)
                  ├─ read  → 파일 읽기
                  ├─ write → 파일 쓰기
                  ├─ edit  → 파일 수정
                  └─ bash  → 명령 실행
```

---

## 1. 기본 실행 패턴

### 비대화형 작업 위임 (`-p` 플래그)

```bash
pi --provider zai --model glm-5.1 -p "여기에 작업 지시 작성"
```

`-p` / `--print`: Pi가 작업을 완료하면 결과를 stdout에 출력하고 종료합니다.
파일 작성이 필요한 경우 Pi가 `write` 도구로 직접 파일을 생성합니다.

### 파일 작성 위임 (검증된 패턴)

```bash
pi --provider zai --model glm-5.1 -p \
  "X에 대해 조사하고 /절대/경로/파일명.md 에 한국어로 보고서를 작성해줘"
```

**중요**: 파일 경로는 반드시 절대 경로로 지정하세요. 상대 경로는 Pi가 실행되는 working directory 기준으로 해석됩니다.

### 파일을 컨텍스트로 전달 (`@` 프리픽스)

```bash
pi --provider zai --model glm-5.1 -p @파일명.md "이 파일을 분석해줘"
pi --provider zai --model glm-5.1 -p @a.py @b.py "두 파일의 차이점을 설명해줘"
```

---

## 2. 타임아웃 설정 (필수)

Pi는 LLM API 왕복 + 도구 실행 시간이 포함되므로 **Bash 도구의 timeout 파라미터를 반드시 설정**하세요.

| 작업 유형 | 권장 타임아웃(ms) |
|-----------|-----------------|
| 단순 텍스트 응답 | `30_000` |
| 파일 1~2개 읽기/쓰기 | `60_000` ~ `120_000` |
| 다단계 조사 + 보고서 작성 | `180_000` ~ `300_000` |
| 복잡한 코드 수정 | `300_000` ~ `600_000` |

기본값(120,000ms)은 간단한 작업에만 충분합니다. 보고서 작성 등 다단계 작업은 반드시 명시 설정하세요.

---

## 3. 주요 옵션 레퍼런스

| 옵션 | 설명 |
|------|------|
| `--provider zai` | z.ai 프로바이더 지정 (항상 포함) |
| `--model glm-5.1` | 모델 지정 (`--model zai/glm-5.1` 형식도 가능) |
| `-p "..."` | 비대화형 실행 후 종료 |
| `--thinking <level>` | 추론 수준: `off` / `minimal` / `low` / `medium` / `high` / `xhigh` |
| `--tools read,bash` | 허용 도구 화이트리스트 (쓰기 금지 등 제한 시) |
| `--no-tools` | 모든 도구 비활성화 (순수 텍스트 응답만 필요 시) |
| `--system-prompt "..."` | 시스템 프롬프트 교체 |
| `--append-system-prompt "..."` | 기존 시스템 프롬프트에 추가 |
| `--no-session` | 세션 저장 안 함 (일회성 작업, 개인정보 보호) |
| `--continue` / `-c` | 직전 세션 이어서 진행 |
| `--session <id>` | 특정 세션 파일 지정 |
| `--api-key <key>` | 임시 API 키 오버라이드 |

---

## 4. 실전 예시

### 조사 + 보고서 작성

```bash
pi --provider zai --model glm-5.1 -p \
  "2026년 기준 Python 비동기 프레임워크 비교 조사 후 \
  $HOME/pi-workspace/docs/reports/async_frameworks.md 에 한국어로 보고서 작성해줘. \
  FastAPI, aiohttp, Starlette를 성능/생태계/사용 편의성 기준으로 비교할 것."
```

### 코드 리뷰

```bash
pi --provider zai --model glm-5.1 -p \
  @$HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/index.ts \
  "이 코드를 리뷰하고 개선점을 /tmp/review.md 에 작성해줘"
```

### 복잡한 추론 (thinking 활성화)

```bash
pi --provider zai --model glm-5.1 --thinking high -p \
  "다음 알고리즘의 시간복잡도를 분석하고 최적화 방법을 제안해줘: ..."
```

### 읽기 전용 분석 (쓰기 도구 비활성화)

```bash
pi --provider zai --model glm-5.1 --tools read,bash -p \
  "src/ 디렉토리의 TypeScript 파일들을 읽고 전체 아키텍처를 설명해줘"
```

### 이미지 포함 작업

```bash
pi --provider zai --model glm-5v-turbo -p \
  @screenshot.png "이 UI 스크린샷에서 개선할 점을 찾아줘"
```

### 세션 저장 없이 일회성 실행

```bash
pi --provider zai --model glm-5.1 --no-session -p "민감한 정보 처리 작업"
```

---

## 5. 사용 가능한 모델

```
provider  model         context   max-out   thinking  images
zai       glm-4.5-air   131.1K    98.3K     yes       no     ← 빠른 응답
zai       glm-4.7       204.8K    131.1K    yes       no     ← 넓은 컨텍스트
zai       glm-5-turbo   200K      131.1K    yes       no
zai       glm-5.1       200K      131.1K    yes       no     ← 기본 권장
zai       glm-5v-turbo  200K      131.1K    yes       yes    ← 이미지 지원
```

최신 목록 확인: `pi --list-models zai`

---

## 6. 프롬프트 작성 팁

Pi(GLM-5.1)에게 효과적으로 지시하는 방법:

### 파일 경로는 항상 절대 경로

```
좋음: "$HOME/pi-workspace/docs/reports/result.md 에 저장해줘"
나쁨: "result.md 에 저장해줘" (Pi의 working directory에 따라 위치가 달라짐)
```

### 출력 형식을 명시

```
"마크다운 형식으로 작성하되, 섹션별로 ## 헤더를 사용하고 표가 필요한 곳엔 markdown 표를 써줘"
```

### 완료 기준을 구체적으로

```
"보고서에는 반드시 다음 5개 섹션이 포함되어야 함: 1) 개요, 2) 비교 분석, ..."
```

### 언어 지정

```
"한국어로 작성해줘" 또는 "영어로 작성해줘"를 명시하면 일관된 언어로 출력됨
```

---

## 7. 커스텀 확장 활용

`~/pi-workspace` 디렉토리에서 실행하면 `pi-claude-parity-enforcer` 확장이 자동 로드됩니다.

이 확장은 다음을 강제합니다:
- 정확한 검색 (`rg -F` 이외의 grep은 차단)
- 세션 시작 시 `.pi-lifeline/` 컨텍스트 자동 주입
- 컴팩션 전 중요 결정·규칙 자동 보존
- 수정 파일 자동 추적 (`active-files.md`)

확장 없이 실행하려면:
```bash
pi --no-extensions --provider zai --model glm-5.1 -p "작업 지시"
```

---

## 8. 주의사항

### Pi에게 위임하면 안 되는 작업

아래 작업은 시스템 안정성 문제로 **절대 지시하지 마세요**:

```
systemctl enable / cron @reboot / autostart 등록
/boot/config.txt, /boot/cmdline.txt 수정
rm -rf 등 파괴적 삭제
apt upgrade 등 시스템 전역 패키지 변경
```

**사유**: 2026-04-13, systemctl enable로 인한 무한 재부팅 루프 사고.

### stdout 파싱 주의

Pi는 작업 중 진행 상황을 stderr/stdout에 혼합 출력합니다. 결과 파싱이 필요하면 `--mode json` 옵션을 사용하세요:

```bash
pi --provider zai --model glm-5.1 --mode json -p "작업 지시" 2>/dev/null
```

---

## 검증된 작동 이력

| 날짜 | 작업 내용 | 산출물 | 모델 | 비고 |
|------|-----------|--------|------|------|
| 2026-05-09 | z.ai API 연동 첫 테스트 | — | glm-5.1 | "안녕하세요" 응답 확인 |
| 2026-05-09 | RPi 로컬 LLM 조사 + 보고서 자동 작성 | `docs/reports/rpi_local_llm_report.md` (14KB, 344줄) | glm-5.1 | Claude Code → Pi → 파일 생성 전 과정 검증 |
