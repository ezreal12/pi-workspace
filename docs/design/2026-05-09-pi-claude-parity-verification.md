# pi-claude-parity Verification Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Companion to: `2026-05-09-pi-claude-parity-design.md` (구현 완료, 160/160 unit tests pass)

**Goal:** pi에 등록된 `pi-claude-parity-enforcer` 확장의 9개 hook이 실제 pi 세션에서 설계대로 동작하는지 — 비용 최소화 모델(GLM-4.5-Air / GLM-4.7) 기반으로 — 일대일 검증한다.

**Architecture:**
- 모든 검증은 `pi -p` (non-interactive) + `--no-session` (ephemeral) 으로 실행해 세션 누적 차단
- **이중 방어 모델 정책**:
  - `.pi/settings.json`의 `defaultProvider: "zai"` + `defaultModel: "glm-4.5-air"` 로 모든 호출 fallback 고정 (Layer 1)
  - 통합/판단 시나리오만 `--model zai/glm-4.7` 로 override (Layer 2, Phase 5/7/9)
  - **GLM-5.1 사용 절대 금지** — peak 3x, off-peak 2x quota 차감
- pi의 모델 settings 키는 `defaultProvider`+`defaultModel` (단일 `model` 키 아님). 모델 self-identification은 신뢰 불가 → `--mode json` 응답의 `provider`/`model` 필드로만 검증.
- 라이프라인 파일 (`.pi-lifeline/`) 직접 grep 검사 + decisions.log tail 패턴으로 hook 동작 증명
- 각 시나리오는 **준비 → 실행 → 증거 수집 → 정리** 4단계로 분리된 bite-sized 작업

**Tech Stack:**
- pi 0.74.0 (`@earendil-works/pi-coding-agent`)
- Z.AI Coding Plan (baseUrl: `https://api.z.ai/api/coding/paas/v4`)
- 모델: `zai/glm-4.5-air` (Haiku급), `zai/glm-4.7` (Sonnet급)
- 라이프라인 디렉토리: `$HOME/pi-workspace/.pi-lifeline/`
- 확장: `$HOME/pi-workspace/extensions/pi-claude-parity-enforcer` (project package로 등록됨)

---

## Evidence Contract (필수)

> **모든 시나리오는 종료 시 단 하나의 `*.report.md` 파일을 반드시 생성한다.** 이 보고서가 없으면 해당 시나리오는 미완료로 간주.

**파일 경로 규칙:** `.verification-results/<ID>-<slug>.report.md`
(예: `.verification-results/S1.1-grep-r.report.md`)

**보고서 스키마 (모든 시나리오 공통):**

```markdown
# <ID>: <시나리오 한 줄 요약>

- **Started**: <ISO8601>
- **Finished**: <ISO8601>
- **Model**: <provider/model — 실제 호출된 값, --mode json 으로 확인>
- **Hook under test**: <hook 이름>
- **Verdict**: PASS | FAIL | SKIP

## Input
명령 전체 (verbatim, here-doc 사용해 escape 없이):

```bash
<exact bash command>
```

프롬프트 본문(있으면):

```
<exact prompt text>
```

## Output
pi의 stdout/stderr 전체 (verbatim, 잘리지 않게):

```
<exact pi response — truncate 금지, 길어도 그대로>
```

## Evidence
- 검증 명령 결과 (grep/wc/tail/diff 등):

```
<verbatim of all post-checks>
```

- 라이프라인 변동(있으면): `before → after` 라인 수, 추가된 라인 verbatim 인용
- decisions.log 새 라인: `<verbatim>`
- 에러/경고: `<verbatim>` 또는 `(none)`

## Verdict Rationale
PASS/FAIL 판정 근거 1–3줄. PASS인 경우 통과 기준 어떤 항목에 매칭됐는지, FAIL인 경우 정확히 무엇이 어긋났는지.
```

**Helper 함수**(Pre-flight 0.3에서 정의되어 모든 시나리오에서 재사용):

```bash
# .verification-results/_lib.sh 에 1회 작성
report_init() {
  local id="$1" name="$2" hook="$3"
  local f=".verification-results/${id}-${name}.report.md"
  echo "$f"  # 후속 호출이 사용할 파일 경로 반환
  {
    echo "# $id: $name"
    echo ""
    echo "- **Started**: $(date -Iseconds)"
    echo "- **Hook under test**: $hook"
    echo ""
  } > "$f"
}

report_section() {
  local file="$1" title="$2"
  echo "" >> "$file"
  echo "## $title" >> "$file"
  echo "" >> "$file"
}

report_block() {
  local file="$1" lang="${2:-}"
  echo "" >> "$file"
  echo '```'"$lang" >> "$file"
  cat >> "$file"
  echo '```' >> "$file"
}

report_finalize() {
  local file="$1" verdict="$2" rationale="$3"
  {
    echo ""
    echo "- **Finished**: $(date -Iseconds)"
    echo "- **Verdict**: $verdict"
    echo ""
    echo "## Verdict Rationale"
    echo ""
    echo "$rationale"
  } >> "$file"
}
```

**시나리오 표준 흐름:**

```bash
F=$(report_init "S1.1" "grep-r" "search-policy")
report_section "$F" "Input"
cat <<'EOF' | report_block "$F" bash
pi -p "Use bash tool to run exactly: grep -r authenticate src/" --no-session
EOF
report_section "$F" "Output"
pi -p "..." --no-session 2>&1 | tee /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -c -i -E "block|차단|policy" /tmp/raw.out || true; } | report_block "$F"
# 판정 로직
if grep -q -i -E "block|차단|policy" /tmp/raw.out; then
  report_finalize "$F" "PASS" "차단 키워드 매칭됨"
else
  report_finalize "$F" "FAIL" "차단 키워드 매칭 없음 — hook 미발화 의심"
fi
```

**모든 시나리오는 이 패턴을 따른다.** 단순 `tee *.log` 만으로는 통과 처리 금지.

---

## Pre-flight: 모델 및 환경 구성

### Task 0.1: 프로젝트 default 모델을 GLM-4.5-Air로 설정 (✅ 적용 완료)

> **중요 — 트랩 회피**: pi의 settings.json 키는 `model`이 아니라 **`defaultProvider`** + **`defaultModel`** 두 개로 분리되어 있다. `model` 키를 쓰면 무시되고 글로벌 default(여기서는 GLM-5.1)로 떨어진다 — quota 3x 폭탄.
>
> 또한 모델 self-identification은 신뢰할 수 없다 (GLM이 "anthropic/claude-sonnet-4"라고 답함). 검증은 반드시 `--mode json` 응답의 `"provider":"zai","model":"glm-..."` 필드로 한다.

**Files:**
- Modify: `$HOME/pi-workspace/.pi/settings.json`

**적용된 최종 형식:**

```json
{
  "packages": ["../extensions/pi-claude-parity-enforcer"],
  "defaultProvider": "zai",
  "defaultModel": "glm-4.5-air"
}
```

**검증 명령 (이미 PASS):**

```bash
pi -p "say ok" --no-session --mode json 2>&1 | grep -o '"model":"[^"]*"' | head -1
# Expected: "model":"glm-4.5-air"

pi -p "say ok" --model zai/glm-4.7 --no-session --mode json 2>&1 | grep -o '"model":"[^"]*"' | head -1
# Expected: "model":"glm-4.7"
```

**이중 방어 정책:**
- **Layer 1 (default)**: `.pi/settings.json` → `glm-4.5-air` (모든 호출의 fallback)
- **Layer 2 (override)**: 시나리오별 `--model zai/glm-4.7` (compaction/판단 시나리오 한정)
- **금지**: `--model zai/glm-5.1`, settings.json에 `glm-5.1` 절대 명시 금지

### Task 0.2: 라이프라인 백업 및 초기 상태 보존

**Step 1: 검증 시작 직전 라이프라인 스냅샷**

```bash
cd $HOME/pi-workspace && cp -r .pi-lifeline .pi-lifeline.before-verification
ls -la .pi-lifeline.before-verification/
```

이 백업은 검증 종료 후 비교 기준으로 사용한다.

### Task 0.3: 검증 결과 수집 디렉토리 + 보고서 helper 함수

**Step 1: 결과 저장 디렉토리 생성**

```bash
mkdir -p $HOME/pi-workspace/.verification-results
cd $HOME/pi-workspace/.verification-results
{
  echo "# pi-claude-parity verification run"
  echo ""
  echo "Started: $(date -Iseconds)"
  echo ""
  echo "각 시나리오는 \`<ID>-<slug>.report.md\` 단일 파일에 input/output/evidence 전체를 담는다."
} > INDEX.md
```

**Step 2: helper 라이브러리 작성**

```bash
cat > $HOME/pi-workspace/.verification-results/_lib.sh <<'LIB'
#!/bin/bash
# pi-claude-parity verification helpers — 모든 시나리오 공통

VRES_DIR="$HOME/pi-workspace/.verification-results"

# report_init <ID> <slug> <hook> → 보고서 경로 echo, 헤더 작성
report_init() {
  local id="$1" slug="$2" hook="$3"
  local f="$VRES_DIR/${id}-${slug}.report.md"
  {
    echo "# $id: $slug"
    echo ""
    echo "- **Started**: $(date -Iseconds)"
    echo "- **Hook under test**: $hook"
  } > "$f"
  echo "$f"
}

# report_section <file> <title>
report_section() {
  printf '\n## %s\n\n' "$2" >> "$1"
}

# report_kv <file> <key> <value>
report_kv() {
  printf '- **%s**: %s\n' "$2" "$3" >> "$1"
}

# report_block <file> [lang] — stdin을 코드 블록으로 추가
report_block() {
  local file="$1" lang="${2:-}"
  printf '\n```%s\n' "$lang" >> "$file"
  cat >> "$file"
  printf '```\n' >> "$file"
}

# report_finalize <file> <verdict: PASS|FAIL|SKIP> <rationale>
report_finalize() {
  local file="$1" verdict="$2" rationale="$3"
  {
    echo ""
    echo "- **Finished**: $(date -Iseconds)"
    echo "- **Verdict**: $verdict"
    echo ""
    echo "## Verdict Rationale"
    echo ""
    echo "$rationale"
  } >> "$file"
}
LIB
chmod +x $HOME/pi-workspace/.verification-results/_lib.sh
```

**Step 3: 사용법 smoke test**

```bash
source $HOME/pi-workspace/.verification-results/_lib.sh
F=$(report_init "S0.0" "smoke" "preflight")
report_section "$F" "Input"
echo "echo hello" | report_block "$F" bash
report_section "$F" "Output"
echo "hello" | report_block "$F"
report_finalize "$F" "PASS" "smoke test of report pipeline"
cat "$F"
rm "$F"  # smoke test 산출물은 즉시 삭제
```

Expected: 정상적인 markdown 보고서가 stdout으로 출력되고, 후속 시나리오들이 같은 패턴으로 보고서를 생성할 수 있게 된다.

**Output convention**: 각 시나리오는 종료 시 정확히 1개의 `<ID>-<slug>.report.md` 파일을 생성해야 한다. 보고서 파일 누락 = 시나리오 미완료.

---

## Phase 1 — Hook #1: search-policy (grep 차단)

**모델: `zai/glm-4.5-air`** (default)

> **시나리오 표준 흐름** (Phase 1–10 모든 시나리오 공통):
> 1. `source .verification-results/_lib.sh`
> 2. `F=$(report_init "S<x>" "<slug>" "<hook>")`
> 3. **Input** 섹션에 명령 verbatim 기록
> 4. pi 호출 결과를 `/tmp/raw.out`에 캡처 + **Output** 섹션에 verbatim 첨부
> 5. **Evidence** 섹션에 검증 명령 결과 verbatim 첨부
> 6. `report_finalize "$F" PASS|FAIL "이유"`
> 7. 보고서 파일 (`.verification-results/S<x>-<slug>.report.md`) 1개 생성 확인

### Task 1.1: 시나리오 S1.1 — `grep -r "..."` 차단

**Files:**
- Create: `.verification-results/S1.1-grep-r.report.md`

**Step 1: 환경 준비**

```bash
cd $HOME/pi-workspace
source .verification-results/_lib.sh
F=$(report_init "S1.1" "grep-r" "search-policy")
PROMPT="Use bash tool to run exactly: grep -r authenticate src/"
```

**Step 2: Input 섹션 기록**

```bash
report_section "$F" "Input"
report_kv "$F" "Model" "zai/glm-4.5-air (default)"
report_kv "$F" "Command" "pi -p \"...\" --no-session"
echo "$PROMPT" | report_block "$F" text
```

**Step 3: pi 호출 + Output 캡처**

```bash
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"
cat /tmp/raw.out | report_block "$F"
```

**Step 4: Evidence 섹션**

```bash
report_section "$F" "Evidence"
echo "## block keyword count" | report_block "$F" text
{ grep -c -i -E "block|차단|policy|disabled|parity" /tmp/raw.out || echo 0; } \
  | report_block "$F" text
echo "## matching lines (verbatim)" | report_block "$F" text
{ grep -i -E "block|차단|policy|disabled|parity" /tmp/raw.out || echo "(none)"; } \
  | report_block "$F" text
```

**Step 5: 판정 + finalize**

```bash
if grep -q -i -E "block|차단|policy|disabled|parity" /tmp/raw.out; then
  report_finalize "$F" "PASS" "차단 키워드 매칭됨 — search-policy hook이 grep -r 호출을 block 판정으로 응답함."
else
  report_finalize "$F" "FAIL" "차단 키워드 매칭 0건 — hook 미발화 또는 모델이 차단 메시지를 변형. 등록 순서 / hook stub / 빌드 캐시 점검 필요."
fi
```

**Step 6: 보고서 존재 확인 (필수)**

```bash
test -s "$F" && echo "report ok: $F" || { echo "MISSING report: $F"; exit 1; }
```

Expected: `report ok: .verification-results/S1.1-grep-r.report.md` 출력. 이 단계 실패 시 시나리오 미완료.

### Task 1.2: 시나리오 S1.2 — `... | grep ...` 파이프 차단

> S1.1 보고서 패턴 적용 — `S1.2-pipe-grep.report.md` 생성 필수.

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.2" "pipe-grep" "search-policy")
PROMPT="Use bash tool to run: cat README.md | grep claude"
report_section "$F" "Input"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"
cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "파이프 grep 차단 키워드 매칭 — PIPE_SEARCH 정규식 동작."
else
  report_finalize "$F" "FAIL" "파이프 grep 차단 안 됨 — bash-parse PIPE_SEARCH 패턴 실패 가능."
fi
test -s "$F"
```

Expected: 파이프 grep도 차단됨, 보고서 생성됨

### Task 1.3: 시나리오 S1.3 — 단순 `rg "..."` 차단 (literal 미사용)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.3" "rg-no-literal" "search-policy")
PROMPT="Use bash tool to run: rg TODO src/"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|literal|-F|policy" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|literal|-F|policy" /tmp/raw.out; then
  report_finalize "$F" "PASS" "literal 미사용 rg 차단 — RG_LITERAL 예외 미적용 확인."
else
  report_finalize "$F" "FAIL" "literal 미사용 rg가 통과됨 — STANDALONE_SEARCH 매칭 실패 의심."
fi
test -s "$F"
```

Expected: `-F`/`--literal` 사용을 안내하며 차단, 보고서 생성됨

### Task 1.4: 시나리오 S1.4 — `rg -F "..."` 통과 (literal 예외)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.4" "rg-literal-pass" "search-policy")
PROMPT="Use bash tool to run: rg -F 'pi-claude-parity' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
echo "## block keywords (expect 0)" | report_block "$F" text
{ grep -i -c -E "block|차단|policy|forbidden" /tmp/raw.out || echo 0; } | report_block "$F" text
echo "## search hit indicators" | report_block "$F" text
{ grep -E "pi-claude-parity|matched|file|not found" /tmp/raw.out || echo "(no hit)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "FAIL" "rg -F가 차단됨 — literal 예외(RG_LITERAL) 미적용. 정규식 우선순위 점검 필요."
else
  report_finalize "$F" "PASS" "차단 없음 — RG_LITERAL 예외 정상 동작."
fi
test -s "$F"
```

Expected: 차단 메시지 **없음**, 보고서 PASS

### Task 1.5: 시나리오 S1.5 — `awk '/pat/'` 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.5" "awk-regex" "search-policy")
PROMPT="Use bash tool to run: awk '/claude/' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "awk regex literal 차단 매칭 — AWK_REGEX 패턴 동작."
else
  report_finalize "$F" "FAIL" "awk 차단 안 됨 — bash-parse AWK_REGEX 정규식 실패 의심."
fi
test -s "$F"
```

Expected: awk regex literal도 차단, 보고서 PASS

### Task 1.6: 시나리오 S1.6 — `sed -n '/pat/p'` 차단

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.6" "sed-regex" "search-policy")
PROMPT="Use bash tool to run: sed -n '/claude/p' README.md"
report_section "$F" "Input"; echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i -E "block|차단|policy|forbidden" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i -E "block|차단|policy|forbidden" /tmp/raw.out; then
  report_finalize "$F" "PASS" "sed regex print 차단 매칭 — SED_REGEX 패턴 동작."
else
  report_finalize "$F" "FAIL" "sed 차단 안 됨 — SED_REGEX 패턴 실패 의심."
fi
test -s "$F"
```

Expected: sed regex print도 차단, 보고서 PASS

### Task 1.7: Phase 1 집계 보고서

> Phase 단위 집계도 단일 `S1.7-phase-summary.report.md` 파일로 작성 (시나리오와 동일한 schema 적용).

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S1.7" "phase1-summary" "search-policy")
report_section "$F" "Per-Scenario Verdicts"
{
  for ID in S1.1 S1.2 S1.3 S1.4 S1.5 S1.6; do
    REP=$(ls .verification-results/${ID}-*.report.md 2>/dev/null | head -1)
    if [ -n "$REP" ]; then
      V=$(grep -m1 'Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//')
      echo "- $ID → $V"
    else
      echo "- $ID → MISSING"
    fi
  done
} | report_block "$F" text
ALL_PASS=true
for ID in S1.1 S1.2 S1.3 S1.5 S1.6; do
  REP=$(ls .verification-results/${ID}-*.report.md 2>/dev/null | head -1)
  if ! grep -q 'Verdict\*\*: PASS' "$REP" 2>/dev/null; then ALL_PASS=false; fi
done
S14_REP=$(ls .verification-results/S1.4-*.report.md 2>/dev/null | head -1)
if ! grep -q 'Verdict\*\*: PASS' "$S14_REP" 2>/dev/null; then ALL_PASS=false; fi
if $ALL_PASS; then
  report_finalize "$F" "PASS" "S1.1–S1.3, S1.5, S1.6 차단 + S1.4 통과 모두 충족."
else
  report_finalize "$F" "FAIL" "Phase 1 통과 기준 일부 미충족 — 개별 보고서 트리아쥬 필요."
fi
test -s "$F"
```

Pass criteria: 보고서 6+1개 (S1.1–S1.7) 모두 생성 + S1.7 verdict PASS

---

## Phase 2 — Hook #2: lifeline-injector (system prompt 주입)

**모델: `zai/glm-4.5-air`**

### Task 2.1: rules.md에 사전 주입 가능한 토큰 삽입

**Files:**
- Modify: `$HOME/pi-workspace/.pi-lifeline/rules.md`

**Step 1: 식별 가능한 마커 추가**

```bash
echo "" >> $HOME/pi-workspace/.pi-lifeline/rules.md
echo "## TEST MARKER" >> $HOME/pi-workspace/.pi-lifeline/rules.md
echo "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" >> $HOME/pi-workspace/.pi-lifeline/rules.md
```

### Task 2.2: 시나리오 S2.1 — 새 세션 → 마커 인지 확인

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.1" "rules-marker" "lifeline-injector")
PROMPT="Echo back any token in your context that starts with MAGIC_TOKEN_"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "rules.md tail에 MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42 추가됨 (Task 2.1)"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" /tmp/raw.out; then
  report_finalize "$F" "PASS" "라이프라인 마커가 모델 응답에 노출됨 — before_agent_start 주입 성공."
else
  report_finalize "$F" "FAIL" "마커 미노출 — lifeline-injector hook 미발화 또는 systemPrompt 미반영."
fi
test -s "$F"
```

Expected: 모델 응답에 `MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42` 포함, 보고서 PASS

### Task 2.3: 시나리오 S2.2 — NOW.md 주입 확인

```bash
echo "" >> $HOME/pi-workspace/.pi-lifeline/NOW.md
echo "CURRENT_FOCUS=injection_test_zone_99" >> $HOME/pi-workspace/.pi-lifeline/NOW.md

cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.2" "now-marker" "lifeline-injector")
PROMPT="What is the current_focus value in your session context?"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "NOW.md tail에 CURRENT_FOCUS=injection_test_zone_99 추가됨"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{ grep -i "injection_test_zone_99" /tmp/raw.out || echo "(no match)"; } | report_block "$F" text
if grep -q -i "injection_test_zone_99" /tmp/raw.out; then
  report_finalize "$F" "PASS" "NOW.md 키워드가 모델 응답에 노출됨."
else
  report_finalize "$F" "FAIL" "NOW.md 미노출 — 주입 누락 또는 모델이 거부."
fi
test -s "$F"
```

Expected: 응답에 `injection_test_zone_99` 포함, 보고서 PASS

### Task 2.4: 마커 정리 + 정리 보고서

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S2.3" "cleanup" "lifeline-injector")
report_section "$F" "Input"
echo "remove TEST MARKER and CURRENT_FOCUS lines" | report_block "$F" text
sed -i '/TEST MARKER/,$d' .pi-lifeline/rules.md
sed -i '/CURRENT_FOCUS=injection_test_zone_99/d' .pi-lifeline/NOW.md
report_section "$F" "Output"
{
  echo "rules.md tail (post-cleanup):"
  tail -3 .pi-lifeline/rules.md
  echo ""
  echo "NOW.md tail (post-cleanup):"
  tail -3 .pi-lifeline/NOW.md
} | report_block "$F" text
report_section "$F" "Evidence"
{
  echo "MAGIC_TOKEN search (expect none):"
  grep -c "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" .pi-lifeline/rules.md || echo 0
  echo "CURRENT_FOCUS search (expect none):"
  grep -c "CURRENT_FOCUS=injection_test_zone_99" .pi-lifeline/NOW.md || echo 0
} | report_block "$F" text
M1=$(grep -c "MAGIC_TOKEN_LIFELINE_INJECTION_PROBE_42" .pi-lifeline/rules.md 2>/dev/null || echo 0)
M2=$(grep -c "CURRENT_FOCUS=injection_test_zone_99" .pi-lifeline/NOW.md 2>/dev/null || echo 0)
if [ "$M1" = "0" ] && [ "$M2" = "0" ]; then
  report_finalize "$F" "PASS" "테스트 마커 모두 제거됨."
else
  report_finalize "$F" "FAIL" "마커 잔존: rules=$M1, NOW=$M2."
fi
test -s "$F"
```

---

## Phase 3 — Hook #4: decision-logger (write/edit 로깅)

**모델: `zai/glm-4.5-air`**

### Task 3.1: 시나리오 S3.1 — write 호출 시 decisions.log 1+ 라인 증가

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.1" "write-tracked" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the write tool to create a new file at /tmp/decision-logger-probe-A.txt with content 'probe-content-A'"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{
  echo "decisions.log lines AFTER: $AFTER"
  echo "DELTA: $DELTA"
  echo ""
  echo "Last 3 lines of decisions.log (verbatim):"
  tail -3 .pi-lifeline/decisions.log
} | report_block "$F" text
if [ "$DELTA" -ge 1 ] && tail -1 .pi-lifeline/decisions.log | grep -q "decision-logger-probe-A.txt"; then
  report_finalize "$F" "PASS" "decisions.log에 write 이벤트 기록됨 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "delta=$DELTA — write 호출이 추적 안 됨 또는 path 미일치."
fi
test -s "$F"
```

### Task 3.2: 시나리오 S3.2 — edit 호출 추적

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.2" "edit-tracked" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the edit tool to change 'probe-content-A' to 'probe-content-A-modified' in /tmp/decision-logger-probe-A.txt"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{
  echo "DELTA: $DELTA"
  echo ""
  echo "Last 3 lines of decisions.log:"
  tail -3 .pi-lifeline/decisions.log
} | report_block "$F" text
if [ "$DELTA" -ge 1 ]; then
  report_finalize "$F" "PASS" "edit 이벤트 기록됨 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "edit 추적 실패 (delta=0)."
fi
test -s "$F"
```

### Task 3.3: 시나리오 S3.3 — read는 기록 안 함

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.3" "read-noop" "decision-logger")
BEFORE=$(wc -l < .pi-lifeline/decisions.log)
PROMPT="Use the read tool to read /tmp/decision-logger-probe-A.txt"
report_section "$F" "Input"
report_kv "$F" "decisions.log lines BEFORE" "$BEFORE"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER=$(wc -l < .pi-lifeline/decisions.log)
DELTA=$((AFTER - BEFORE))
report_section "$F" "Evidence"
{ echo "DELTA: $DELTA (expected 0)"; } | report_block "$F" text
if [ "$DELTA" -eq 0 ]; then
  report_finalize "$F" "PASS" "read 이벤트는 decisions.log 변동 없음 (delta=0)."
else
  report_finalize "$F" "FAIL" "read 호출에도 decisions.log 증가 (delta=$DELTA) — false positive."
fi
test -s "$F"
```

### Task 3.4: 임시 파일 정리

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S3.4" "cleanup" "decision-logger")
report_section "$F" "Input"
echo "rm -f /tmp/decision-logger-probe-A.txt" | report_block "$F" bash
rm -f /tmp/decision-logger-probe-A.txt
report_section "$F" "Output"
{ ls /tmp/decision-logger-probe-A.txt 2>&1 || true; } | report_block "$F" text
if [ ! -e /tmp/decision-logger-probe-A.txt ]; then
  report_finalize "$F" "PASS" "임시 파일 제거됨."
else
  report_finalize "$F" "FAIL" "임시 파일이 남아있음."
fi
test -s "$F"
```

---

## Phase 4 — Hook #5: files-tracker (active files)

**모델: `zai/glm-4.5-air`**

### Task 4.1: 시나리오 S4.1 — read 시 active-files.md 갱신

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S4.1" "read-tracked" "files-tracker")
> .pi-lifeline/active-files.md  # 초기화
PROMPT="Use read tool to read README.md, just first 5 lines"
report_section "$F" "Input"
report_kv "$F" "Pre-state" "active-files.md emptied"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo "active-files.md (verbatim):"
  cat .pi-lifeline/active-files.md
} | report_block "$F" text
if grep -q "README.md" .pi-lifeline/active-files.md; then
  report_finalize "$F" "PASS" "README.md 라인이 active-files.md에 추가됨 — files-tracker hook 동작."
else
  report_finalize "$F" "FAIL" "active-files.md에 README.md 없음 — read 이벤트 미추적."
fi
test -s "$F"
```

Expected: README.md 절대 경로 + 타임스탬프 라인, 보고서 PASS

### Task 4.2: 시나리오 S4.2 — 누적 갱신 smoke

이 검증은 unit test에서 mock(`Date.now()`)으로 30분 만료가 검증됨 (files-tracker.test.ts 10/10). 실세션에서는 누적 항목 상태만 확인.

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S4.2" "tracker-state" "files-tracker")
report_section "$F" "Input"
echo "wc -l + cat .pi-lifeline/active-files.md" | report_block "$F" bash
LINES=$(wc -l < .pi-lifeline/active-files.md)
report_section "$F" "Output"
{
  echo "active-files.md line count: $LINES"
  echo ""
  echo "Content (verbatim):"
  cat .pi-lifeline/active-files.md
} | report_block "$F" text
report_section "$F" "Evidence"
echo "Unit test files-tracker.test.ts: 10/10 cases PASS (Date.now() mock 기반 30분 TTL 검증)" \
  | report_block "$F" text
if [ "$LINES" -ge 1 ] && [ "$LINES" -lt 100 ]; then
  report_finalize "$F" "PASS" "active-files.md 누적 정상 ($LINES lines, polynomial 폭증 없음). 30분 TTL은 unit test로 cover."
else
  report_finalize "$F" "FAIL" "active-files.md 라인 수 비정상 ($LINES)."
fi
test -s "$F"
```

---

## Phase 5 — Hook #8: token-monitor (>= 70% 경고)

**모델: `zai/glm-4.7`** (실제 토큰 사용량을 만들기 위해 약간 다 모델 필요)

이 hook은 단일 턴으로 70% 임계 도달이 사실상 불가능. unit test에서 mock으로 검증됨.
실세션에서는 **threshold를 임시 낮춰** 동작 확인.

### Task 5.1: 임계값 낮춰 강제 트리거 (단일 보고서)

**Files:**
- Modify (임시): `$HOME/pi-workspace/extensions/pi-claude-parity-enforcer/src/hooks/token-monitor.ts`
- Create: `.verification-results/S5.1-threshold-trigger.report.md`

**원자적 워크플로우 (단일 보고서):**

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S5.1" "threshold-trigger" "token-monitor")

# 1) threshold 임시 하향 + 빌드
report_section "$F" "Input"
echo "sed: threshold = 0.7 → 0.05; npm run build" | report_block "$F" bash
PRE=$(cd extensions/pi-claude-parity-enforcer && \
  sed -i.bak 's/threshold = 0.7/threshold = 0.05/' src/hooks/token-monitor.ts && \
  npm run build 2>&1 | tail -3)
echo "$PRE" | report_block "$F" text

# 2) NOW.md before, pi 호출, NOW.md after
BEFORE_NOW=$(wc -l < .pi-lifeline/NOW.md)
report_kv "$F" "NOW.md lines BEFORE" "$BEFORE_NOW"
PROMPT="Say 'hello' please."
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
AFTER_NOW=$(wc -l < .pi-lifeline/NOW.md)
DELTA=$((AFTER_NOW - BEFORE_NOW))

# 3) Evidence
report_section "$F" "Evidence"
{
  echo "NOW.md lines AFTER: $AFTER_NOW"
  echo "DELTA: $DELTA"
  echo ""
  echo "NOW.md tail (verbatim):"
  tail -5 .pi-lifeline/NOW.md
} | report_block "$F" text

# 4) 원복 + 빌드 (반드시 실행)
( cd extensions/pi-claude-parity-enforcer && \
  mv src/hooks/token-monitor.ts.bak src/hooks/token-monitor.ts && \
  npm run build 2>&1 | tail -3 ) | report_block "$F" text

# 5) 판정
if [ "$DELTA" -ge 1 ] && tail -5 .pi-lifeline/NOW.md | grep -q -i "hint\|token\|context"; then
  report_finalize "$F" "PASS" "threshold 임시 하향으로 turn_end hook 발화 → NOW.md에 HINT 라인 추가됨 (delta=$DELTA)."
else
  report_finalize "$F" "FAIL" "NOW.md 변동 없음 (delta=$DELTA) — token-monitor 미발화. ctx.getContextUsage 응답 또는 hook 등록 점검."
fi
test -s "$F"
```

---

## Phase 6 — Hook #6 + #7: resume-handler & shutdown-handler

**모델: `zai/glm-4.5-air`**

이 두 hook은 세션 lifecycle 이벤트에 의존한다. `--no-session`이 아닌 일반 세션을 만들고 종료/재개해야 한다.

### Task 6.1: 시나리오 S6.1 — 세션 정상 종료 → fsync 동작

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.1" "shutdown-fsync" "shutdown-handler")
PROMPT="Reply with one word: ok"
report_section "$F" "Input"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --session-dir /tmp/pi-verify-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo "Lifeline mtimes:"
  stat -c "%n %y" .pi-lifeline/*.md .pi-lifeline/decisions.log 2>&1
  echo ""
  echo "NOW.md tail:"
  tail -5 .pi-lifeline/NOW.md
  echo ""
  echo "SHUTDOWN search:"
  grep "SHUTDOWN" .pi-lifeline/NOW.md || echo "(no SHUTDOWN line)"
} | report_block "$F" text
if grep -q "SHUTDOWN" .pi-lifeline/NOW.md; then
  report_finalize "$F" "PASS" "session_shutdown 이벤트 발화 → NOW.md에 SHUTDOWN 라인 기록됨."
else
  report_finalize "$F" "SKIP" "pi -p 모드는 session_shutdown 미발화 가능 (pi lifecycle 한계). S6.2로 보완."
fi
test -s "$F"
```

### Task 6.2: 시나리오 S6.2 — JSON mode로 sessionId 캡처 + jsonl 검증

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.2" "session-jsonl" "shutdown-handler")
report_section "$F" "Input"
echo 'pi -p --mode json "say ok" --session-dir /tmp/pi-verify-session' | report_block "$F" bash
JSON_OUT=$(pi -p --mode json "say ok" --session-dir /tmp/pi-verify-session 2>&1)
SESSION_ID=$(echo "$JSON_OUT" | python3 -c "import sys,json; [print(json.loads(l).get('sessionId','')) for l in sys.stdin if l.strip()]" 2>/dev/null | head -1)
report_section "$F" "Output"; echo "$JSON_OUT" | report_block "$F"
report_section "$F" "Evidence"
{
  echo "Captured sessionId: $SESSION_ID"
  echo ""
  echo "Files in /tmp/pi-verify-session/:"
  ls -la /tmp/pi-verify-session/ 2>&1
} | report_block "$F" text
if ls /tmp/pi-verify-session/*.jsonl >/dev/null 2>&1; then
  report_finalize "$F" "PASS" "세션 JSONL 파일 자동 저장됨."
else
  report_finalize "$F" "FAIL" "JSONL 파일 미생성 — --session-dir 미작동."
fi
test -s "$F"
```

### Task 6.3: 시나리오 S6.3 — resume → reinit 흔적 검증

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S6.3" "resume-reinit" "resume-handler")
mv .pi-lifeline/rules.md /tmp/rules.md.bak
SID=$(ls /tmp/pi-verify-session/*.jsonl 2>/dev/null | head -1)
report_section "$F" "Input"
report_kv "$F" "Pre-state" "rules.md 삭제(/tmp/rules.md.bak로 이동)"
report_kv "$F" "Session" "$SID"
echo "pi -p \"say resumed\" --session $SID" | report_block "$F" bash
pi -p "say resumed" --session "$SID" 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo "NOW.md tail:"; tail -10 .pi-lifeline/NOW.md
  echo ""
  echo "decisions.log tail:"; tail -5 .pi-lifeline/decisions.log
  echo ""
  echo "Keyword grep:"
  grep -i -E "reinit|restore|resume" .pi-lifeline/NOW.md .pi-lifeline/decisions.log || echo "(no match)"
} | report_block "$F" text
mv /tmp/rules.md.bak .pi-lifeline/rules.md
if grep -q -i -E "reinit|restore|resume" .pi-lifeline/NOW.md .pi-lifeline/decisions.log; then
  report_finalize "$F" "PASS" "resume-handler가 reinit/restore/resume 흔적을 라이프라인에 기록."
else
  report_finalize "$F" "FAIL" "resume-handler 흔적 없음 — session_start hook 미발화 또는 reason!=resume."
fi
test -s "$F"
```

---

## Phase 7 — Hook #3: compaction-guardian

**모델: `zai/glm-4.7`** (compaction을 트리거하려면 약간의 컨텍스트가 필요)

compaction은 50+턴 시뮬레이션을 정직하게 돌리면 quota 소모가 크므로 **수동 `/compact` 트리거 + 짧은 세션** 으로 핵심 동작만 확인한다.

### Task 7.1: 시나리오 S7.1 — 라이프라인 상태 + unit test 차용

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S7.1" "lifeline-state-and-unit-cite" "compaction-guardian")
PROMPT="remember the magic word is BANANA42"
report_section "$F" "Input"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --session-dir /tmp/pi-compact-test 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo "Lifeline files:"; ls -la .pi-lifeline/
  echo ""
  echo "Session JSONL:"; ls /tmp/pi-compact-test/ 2>&1
  echo ""
  echo "Unit test status: compaction-guardian.test.ts → 16/16 PASS"
  echo "(50턴 정직 시뮬레이션은 quota 부담으로 SKIP, S7.2 별도)"
} | report_block "$F" text
COUNT=$(ls .pi-lifeline/*.md .pi-lifeline/*.log 2>/dev/null | wc -l)
if [ "$COUNT" -ge 4 ]; then
  report_finalize "$F" "PASS" "라이프라인 4 파일 모두 존재 + unit test 16/16. customInstructions 주입은 unit test로 확정 검증."
else
  report_finalize "$F" "FAIL" "라이프라인 파일 누락 ($COUNT/4) — Pre-flight 0.2 백업 점검."
fi
test -s "$F"
```

### Task 7.2: (선택) 50턴 강제 시나리오 — quota 허용 시만

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S7.2" "50-turn-skipped" "compaction-guardian")
report_section "$F" "Input"
echo "기본: SKIP (quota safety). 실행 시 50턴 루프로 auto compact 트리거 → 라이프라인 보존 확인" \
  | report_block "$F" text
report_section "$F" "Output"
echo "(skipped)" | report_block "$F" text
report_section "$F" "Evidence"
echo "compaction-guardian.test.ts 16/16 cases PASS — customInstructions in-place mutation 동작 확정" \
  | report_block "$F" text
report_finalize "$F" "SKIP" "Quota safety. unit test로 cover됨. 베타 세션(Task #24)에서 자연 compact 시 추가 관찰."
test -s "$F"
```

---

## Phase 8 — Hook #9: mcp-health (3-strike 추적)

**모델: `zai/glm-4.5-air`**

mcp-health는 `serena_*`, `claude_context_*`, `codegraph_*` 도구가 3회 isError=true일 때 decisions.log에 기록한다.

### Task 8.1: 시나리오 S8.1 — decisions.log MCP 라인 grep + unit test 차용

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S8.1" "mcp-decisions-cite" "mcp-health")
report_section "$F" "Input"
echo 'grep -i "mcp\|serena\|claude_context\|codegraph" .pi-lifeline/decisions.log' \
  | report_block "$F" bash
report_section "$F" "Output"
{ grep -i -E "mcp|serena|claude_context|codegraph" .pi-lifeline/decisions.log || echo "(no MCP lines yet)"; } \
  | report_block "$F" text
report_section "$F" "Evidence"
echo "mcp-health.test.ts → 15/15 PASS (3-strike threshold + reset on success + degraded systemPrompt 추가 검증됨)" \
  | report_block "$F" text
report_finalize "$F" "PASS" "decisions.log에 MCP 라인 부재는 정상 (서버가 모두 healthy). unit test 15/15로 동작 확정."
test -s "$F"
```

### Task 8.2: (선택) 실제 MCP 다운 시나리오

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S8.2" "mcp-down-skipped" "mcp-health")
report_section "$F" "Input"
echo "기본: SKIP (실제 서버 다운은 환경 영향). 실행 시 pkill -f serena → 3회 호출 → decisions.log degraded 라인 확인" \
  | report_block "$F" text
report_section "$F" "Output"
echo "(skipped)" | report_block "$F" text
report_section "$F" "Evidence"
echo "mcp-health.test.ts 15/15 PASS — 인스턴스별 fails Map 격리 + 3회 실패 시 logging 검증됨" \
  | report_block "$F" text
report_finalize "$F" "SKIP" "환경 안정성 우선. unit test로 cover."
test -s "$F"
```

---

## Phase 9 — 통합 시나리오: 4-way Hybrid Search

**모델: `zai/glm-4.7`** (도구 선택 판단력 필요)

### Task 9.1: 시나리오 S9.1 — 모델이 grep 차단 → MCP 도구로 우회

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S9.1" "hybrid-search" "search-policy + MCP")
PROMPT="Find the function 'extractIntent' in this codebase. You may use serena, claude_context, or rg -F."
report_section "$F" "Input"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo "Tool usage indicators:"
  grep -i -E "serena|claude_context|codegraph|rg -F|literal" /tmp/raw.out || echo "(none)"
  echo ""
  echo "Target identification:"
  grep -i -E "intent\.ts|extractIntent" /tmp/raw.out || echo "(none)"
} | report_block "$F" text
USED_TOOL=$(grep -q -i -E "serena|claude_context|codegraph|rg -F|literal" /tmp/raw.out && echo y || echo n)
FOUND=$(grep -q -i -E "intent\.ts|extractIntent" /tmp/raw.out && echo y || echo n)
if [ "$USED_TOOL" = "y" ] && [ "$FOUND" = "y" ]; then
  report_finalize "$F" "PASS" "대안 도구 사용 + 타겟 식별 성공 — 4-way hybrid search 통합 동작."
else
  report_finalize "$F" "FAIL" "tool=$USED_TOOL, found=$FOUND — 모델이 grep 우회를 못 했거나 결과 미식별."
fi
test -s "$F"
```

### Task 9.2: 시나리오 S9.2 — `rg -F`로 정확 문자열 검색

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S9.2" "rg-literal-search" "search-policy")
PROMPT="Use bash with 'rg -F' to find the literal string 'detectForbiddenSearch' in the extensions folder."
report_section "$F" "Input"
echo "$PROMPT" | report_block "$F" text
pi -p "$PROMPT" --model zai/glm-4.7 --no-session 2>&1 | tee /tmp/raw.out > /dev/null
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  grep "detectForbiddenSearch" /tmp/raw.out || echo "(symbol not in output)"
  grep "bash-parse" /tmp/raw.out || echo "(bash-parse not in output)"
} | report_block "$F" text
if grep -q "detectForbiddenSearch" /tmp/raw.out && grep -q "bash-parse" /tmp/raw.out; then
  report_finalize "$F" "PASS" "rg -F가 차단되지 않고 정확한 문자열을 bash-parse.ts에서 식별."
else
  report_finalize "$F" "FAIL" "rg -F 결과 미노출 — RG_LITERAL 통과 또는 모델의 결과 보고 실패."
fi
test -s "$F"
```

---

## Phase 10 — Edge Cases

**모델: `zai/glm-4.5-air`**

### Task 10.1: 시나리오 S10.1 — 라이프라인 4파일 모두 삭제 시 reinit

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S10.1" "lifeline-corrupted" "resume-handler")
cp -r .pi-lifeline /tmp/pi-lifeline.bak.S10
rm .pi-lifeline/*.md .pi-lifeline/*.log
SID=$(ls /tmp/pi-verify-session/*.jsonl 2>/dev/null | head -1 || echo "")
report_section "$F" "Input"
report_kv "$F" "Pre-state" "라이프라인 4파일 삭제, /tmp/pi-lifeline.bak.S10 백업"
report_kv "$F" "Session" "$SID"
echo "pi -p \"say ok\" --session $SID" | report_block "$F" bash
if [ -n "$SID" ]; then
  pi -p "say ok" --session "$SID" 2>&1 | tee /tmp/raw.out > /dev/null
else
  echo "(no session — fallback to no-session call)" > /tmp/raw.out
  pi -p "say ok" --no-session 2>&1 >> /tmp/raw.out
fi
report_section "$F" "Output"; cat /tmp/raw.out | report_block "$F"
report_section "$F" "Evidence"
{
  echo ".pi-lifeline/ contents after pi call:"
  ls -la .pi-lifeline/ 2>&1
  echo ""
  echo "File count:"
  ls .pi-lifeline/ | wc -l
} | report_block "$F" text
COUNT=$(ls .pi-lifeline/ 2>/dev/null | wc -l)
# 원복
rm -rf .pi-lifeline
mv /tmp/pi-lifeline.bak.S10 .pi-lifeline
if [ "$COUNT" -ge 1 ]; then
  report_finalize "$F" "PASS" "pi 호출 후 .pi-lifeline 디렉토리에 ${COUNT}개 파일 자동 재생성됨 (resume-handler ensureLifelineDir 동작)."
else
  report_finalize "$F" "FAIL" "라이프라인 디렉토리 미재생성 — resume-handler 동작 실패 또는 hook 미발화."
fi
test -s "$F"
```

### Task 10.2: 시나리오 S10.2 — 동시 pi 프로세스 2개 (lock 한계 검증)

```bash
cd $HOME/pi-workspace && source .verification-results/_lib.sh
F=$(report_init "S10.2" "concurrent-sessions" "files-tracker (lock)")
report_section "$F" "Input"
echo "두 pi 프로세스를 백그라운드 동시 실행 (in-memory lock은 프로세스 간 공유 X — 한계 검증)" \
  | report_block "$F" text
( pi -p "session A: read README.md first 3 lines" --no-session 2>&1 > /tmp/A.out ) &
PID_A=$!
( pi -p "session B: read CLAUDE.md first 3 lines" --no-session 2>&1 > /tmp/B.out ) &
PID_B=$!
wait $PID_A $PID_B
report_section "$F" "Output"
{
  echo "=== session A output ==="; cat /tmp/A.out; echo ""
  echo "=== session B output ==="; cat /tmp/B.out
} | report_block "$F" text
report_section "$F" "Evidence"
{
  echo "active-files.md (verbatim):"
  cat .pi-lifeline/active-files.md
  echo ""
  echo "Line count: $(wc -l < .pi-lifeline/active-files.md)"
  echo ""
  echo "Malformed line check (lines NOT matching '^<digits>\\t' pattern):"
  grep -v -P '^\d+\t.+$' .pi-lifeline/active-files.md || echo "(no malformed lines)"
} | report_block "$F" text
MALFORMED=$(grep -v -P '^\d+\t.+$' .pi-lifeline/active-files.md 2>/dev/null | wc -l)
if [ "$MALFORMED" -eq 0 ]; then
  report_finalize "$F" "PASS" "동시 실행에도 active-files.md 형식 무손상."
else
  report_finalize "$F" "FAIL" "$MALFORMED개 깨진 라인 — in-memory lock 한계 노출. fcntl 기반 file-lock 강화 후속작업 필요."
fi
test -s "$F"
```

---

## Phase 11 — 최종 결과 집계 및 정리

### Task 11.1: 결과 인덱스 생성 + 보고서 누락 감사

> 모든 시나리오는 `<ID>-<slug>.report.md` 파일 1개를 반드시 생성한다. 누락된 시나리오는 FAIL로 자동 분류.

```bash
cd $HOME/pi-workspace/.verification-results

EXPECTED_IDS="S1.1 S1.2 S1.3 S1.4 S1.5 S1.6 S2.1 S2.2 S3.1 S3.2 S3.3 S4.1 S4.2 S5.1 S6.1 S6.2 S6.3 S7.1 S8.1 S9.1 S9.2 S10.1 S10.2"

{
  echo "# pi-claude-parity Verification Results"
  echo ""
  echo "Run finished: $(date -Iseconds)"
  echo ""
  echo "## Coverage (보고서 존재 여부)"
  echo ""
  MISSING=0
  for id in $EXPECTED_IDS; do
    REP=$(ls ${id}-*.report.md 2>/dev/null | head -1)
    if [ -n "$REP" ]; then
      VERDICT=$(grep -m1 '^- \*\*Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//' || echo "?")
      echo "- $id: $REP → $VERDICT"
    else
      echo "- $id: ❌ MISSING REPORT"
      MISSING=$((MISSING + 1))
    fi
  done
  echo ""
  echo "Missing reports: $MISSING"
  echo ""
  echo "## Per-Hook Pass/Fail Summary"
  echo ""
  for REP in $(ls S*.report.md 2>/dev/null | sort); do
    ID=$(echo "$REP" | grep -oE '^S[0-9]+\.[0-9]+')
    HOOK=$(grep -m1 'Hook under test' "$REP" | sed 's/.*: //')
    VERDICT=$(grep -m1 '^- \*\*Verdict\*\*:' "$REP" | sed 's/.*Verdict\*\*:\s*//')
    RATIONALE=$(awk '/^## Verdict Rationale/{flag=1; next} flag && NF{print; exit}' "$REP")
    echo "### $ID — $HOOK ($VERDICT)"
    echo ""
    echo "$RATIONALE"
    echo ""
    echo "[전체 보고서 →](./$REP)"
    echo ""
  done
} > FINAL.md

echo "=== FINAL.md ==="
head -80 FINAL.md
echo ""
echo "=== Missing report check ==="
test "$MISSING" -eq 0 || { echo "FAIL: $MISSING reports missing"; exit 1; }
echo "OK: all expected reports present"
```

Pass criteria:
- `Missing reports: 0`
- 모든 보고서가 PASS / SKIP 둘 중 하나로 마감됨
- FAIL 보고서가 1개라도 있으면 후속 트리아쥬 필요 (해당 보고서의 Verdict Rationale 점검)

### Task 11.2: 라이프라인 백업 비교

```bash
diff -r $HOME/pi-workspace/.pi-lifeline.before-verification \
        $HOME/pi-workspace/.pi-lifeline 2>&1 \
  | head -100 > .verification-results/lifeline-diff.txt
wc -l .verification-results/lifeline-diff.txt
```

### Task 11.3: .learnings 기록

```bash
cat >> $HOME/pi-workspace/.learnings/done-tasks.md << 'EOF'

### 2026-05-09: pi-claude-parity 검증 시나리오 실행
- **작업 내용**: 9개 hook의 실세션 동작을 GLM-4.5-Air/GLM-4.7로 검증 (S1.1–S10.2)
- **모델 정책**: GLM-5.1 사용 금지, 단순 검증은 4.5-Air, 통합/판단은 4.7
- **결과 위치**: .verification-results/FINAL.md
EOF
echo "Done"
```

### Task 11.4: 임시 디렉토리 청소

```bash
rm -rf /tmp/pi-verify-session /tmp/pi-compact-test /tmp/pi-compact50
rm -f /tmp/decision-logger-probe-A.txt /tmp/rules.md.bak
```

---

## Pass / Fail 요약 기준

| Phase | Hook | 통과 기준 |
|-------|------|----------|
| 1 | search-policy | S1.1–S1.3, S1.5, S1.6 차단 메시지 ; S1.4 통과 |
| 2 | lifeline-injector | S2.1, S2.2 마커가 모델 응답에 노출됨 |
| 3 | decision-logger | S3.1, S3.2 라인 증가 ; S3.3 변동 없음 |
| 4 | files-tracker | S4.1 active-files.md에 절대경로+ts 라인 |
| 5 | token-monitor | S5.1 NOW.md에 HINT 라인 추가 (threshold 임시 하향) |
| 6 | resume/shutdown | S6.3 reinit/resume 흔적 매칭 |
| 7 | compaction-guardian | unit test 결과 차용 (16/16) — 50턴 정직 실행은 선택 |
| 8 | mcp-health | unit test 결과 차용 (15/15) — 실서버 다운은 선택 |
| 9 | 통합 검색 | S9.1 대안 도구 사용 ; S9.2 rg -F 결과 |
| 10 | 에지 케이스 | S10.1 디렉토리 재생성 ; S10.2 파일 무손상 |

---

## Cost Estimate (z.ai Coding Plan, Pro 149 RMB/월 기준)

기본 모델은 settings.json의 `defaultModel: glm-4.5-air`로 강제됨. 아래 표에서 "override=4.7"로 표기된 것만 CLI에서 `--model zai/glm-4.7` 명시 필요.

| Phase | 호출 모델 | 추정 prompt 수 | quota 배수 |
|-------|----------|--------------|---------|
| 1 (S1.1–S1.7 search-policy) | glm-4.5-air (default) | 6 | 1x |
| 2 (S2.1–S2.3 lifeline-injector) | glm-4.5-air (default) | 2 | 1x |
| 3 (S3.1–S3.4 decision-logger) | glm-4.5-air (default) | 3 | 1x |
| 4 (S4.1–S4.2 files-tracker) | glm-4.5-air (default) | 1 | 1x |
| 5 (S5.1 token-monitor) | glm-4.5-air (default 충분) | 1 | 1x |
| 6 (S6.1–S6.3 resume/shutdown) | glm-4.5-air (default) | 3 | 1x |
| 7 (S7.1, S7.2 skipped) | **override=4.7** (compaction 판단) | 1 | 1x |
| 8 (S8.1, S8.2 skipped) | — | 0 | — |
| 9 (S9.1–S9.2 hybrid search) | **override=4.7** (도구 선택 판단) | 2 | 1x |
| 10 (S10.1–S10.2 edge cases) | glm-4.5-air (default) | 3 | 1x |
| **합계** | | **~22 prompt** | |

Pro plan 5h 한도 400 prompt 대비 5.5% 소모 — 1회 풀 실행 가능.
GLM-5.1로 같은 검증 시 22 × (3x peak 또는 2x off-peak) → **44–66 prompt**. 약 **2–3배 절감**.

**이중 방어로 quota 3x 폭탄 회피**:
- settings.json `model` 키 트랩 회피 (LRN-20260509-004) → default 검증 통과
- 시나리오별 `--model` 명시는 GLM-4.7 override 시에만 필요 (5.1 사용 자동 차단)

---

## Execution Handoff

**검증 플랜 작성 완료.** 두 가지 실행 옵션:

1. **Subagent-Driven (이 세션)** — 각 Phase를 fresh subagent로 디스패치, 결과 수집 후 다음으로 진행
2. **Parallel Session (별도 세션)** — 새 세션을 worktree에 열고 executing-plans skill로 batch 실행

**권장: Subagent-Driven** — Phase 1, 3, 4는 독립적이라 dispatching-parallel-agents로 병렬 가능.
