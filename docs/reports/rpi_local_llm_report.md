# 라즈베리파이에서 로컬 LLM 실행: 2026년 현황 보고서

> 작성일: 2026-05-09  
> 대상: Raspberry Pi 4 / 5 / 500 / Compute Module 5

---

## 1. 라즈베리파이에서 LLM 실행의 현황 및 가능성

### 1.1 배경

2024년 말 라즈베리파이 5의 등장(BCM2712, Cortex-A76 4코어 @ 2.4GHz)과 ARM NEON/KleidiAI 최적화가 결합하면서, 엣지 디바이스에서의 로컬 LLM 추론이 실용적인 수준에 도달했다. 2025년에는 2GB 램 변형, Pi 500(키보드 일체형), Compute Module 5(최대 16GB RAM)가 추가되어 선택의 폭이 넓어졌다.

### 1.2 현재 가능한 수준

| 구분 | 가능 여부 | 비고 |
|------|----------|------|
| 1B 이하 모델 (Q4) | RPi 4/5 모두 원활 | 챗봇, 간단한 QA |
| 1.5B~3B 모델 (Q4) | RPi 5 4GB 이상 권장 | 실용적 대화 가능 수준 |
| 4B 모델 (Q4) | RPi 5 8GB 필요 | 품질 양호, 속도 저하 감수 |
| 7B~8B 모델 (Q4) | RPi 5 8GB 한계적 | swap 사용 시 극도로 느림 |
| 멀티모달 (VLM) | 제한적 | 4B 이하 비전 모델만 실험적 수준 |

### 1.3 핵심 제약사항

- **RAM**: 8GB 모델조차 OS 오버헤드(약 1~1.5GB)를 제외하면 6~6.5GB만 LLM에 할당 가능
- **GPU 가속 부재**: 라즈베리파이는 범용 GPU 컴퓨팅(OpenCL/CUDA)을 통한 추론 가속이 사실상 불가능하므로 CPU 전용 추론에 의존
- **CPU 성능**: Cortex-A76은 ARM 코어 중 상위권이지만, x86 데스크톱 대비 단일 스레드 성능은 여전히 제한적
- **저장소**: SD 카드는 모델 로딩이 느리므로 USB SSD 또는 NVMe(HAT/CM5 IO 보드) 사용 권장

---

## 2. 주요 경량 LLM 모델 목록

아래는 라즈베리파이에서 실행 가능한 주요 모델들이다. 파일 크기는 **Q4_K_M 양자화(4-bit)** 기준이며, 권장 RAM은 OS 오버헤드를 포함한 최소 시스템 RAM이다.

### 2.1 초소형 모델 (~1B, RPi 4 4GB 이상)

| 모델 | 파라미터 | Q4_K_M 크기 | 권장 RAM | 특징 |
|------|---------|------------|---------|------|
| Qwen3-0.6B-Instruct | 0.6B | ~0.4 GB | 2 GB | 한국어 지원, 가장 가벼운 실용 모델 |
| Llama 3.2-1B-Instruct | 1.2B | ~0.8 GB | 2 GB | Meta 공식, 영어 중심 |
| Gemma 3-1B-IT | 1.0B | ~0.8 GB | 2 GB | Google, 경량 언어모델 |
| TinyLlama-1.1B-Chat | 1.1B | ~0.7 GB | 2 GB | Llama 아키텍처 기반 초경량 |

### 2.2 소형 모델 (1.5B~3B, RPi 5 4GB 이상 권장)

| 모델 | 파라미터 | Q4_K_M 크기 | 권장 RAM | 특징 |
|------|---------|------------|---------|------|
| Qwen3-1.7B | 1.7B | ~1.1 GB | 4 GB | 한국어 우수, reasoning 지원(thinking mode) |
| SmolLM2-1.7B-Instruct | 1.7B | ~1.1 GB | 4 GB | HuggingFace, 경량 고품질 |
| Qwen2.5-3B-Instruct | 3.1B | ~2.0 GB | 4 GB | 한국어 지원, 품질/속도 균형 |
| Llama 3.2-3B-Instruct | 3.2B | ~2.0 GB | 4 GB | Meta 공식, 영어 중심 |
| Gemma 3-4B-IT | 4.0B | ~2.6 GB | 4 GB | Google, 멀티모달 지원(텍스트+이미지) |

### 2.3 중소형 모델 (4B, RPi 5 8GB 권장)

| 모델 | 파라미터 | Q4_K_M 크기 | 권장 RAM | 특징 |
|------|---------|------------|---------|------|
| Qwen3-4B | 4.0B | ~2.6 GB | 8 GB | 한국어 우수, thinking mode 지원 |
| Phi-4-mini-Instruct | 3.8B | ~2.4 GB | 4 GB | Microsoft, 추론/코딩 특화 |
| Gemma 3-4B-IT | 4.0B | ~2.6 GB | 8 GB | 비전 인식 멀티모달 |
| Phi-3.5-mini-Instruct | 3.8B | ~2.4 GB | 4 GB | Microsoft, 128K 컨텍스트 |

### 2.4 한계적 모델 (7B+, RPi 5 8GB 한계)

| 모델 | 파라미터 | Q4_K_M 크기 | 권장 RAM | 비고 |
|------|---------|------------|---------|------|
| Mistral-7B-Instruct-v0.3 | 7.2B | ~4.4 GB | 8 GB | swap 필요, 속도 매우 느림 |
| Llama-3.1-8B-Instruct | 8.0B | ~4.9 GB | 8 GB | swap 필수, 실질적 사용 어려움 |

> **참고**: Q4_K_M 대신 더 작은 Q3 또는 Q2_K 양자화를 사용하면 RAM 요구량을 줄일 수 있으나, 출력 품질이 현저히 저하된다. Q5_K_M은 품질이 더 좋지만 RAM 요구량이 약 25% 증가한다.

---

## 3. 대표 실행 프레임워크

### 3.1 llama.cpp (권장)

| 항목 | 내용 |
|------|------|
| 저장소 | https://github.com/ggml-org/llama.cpp |
| 최신 버전 | b9073 (2026-05-08) |
| 라이선스 | MIT |
| 언어 | C/C++ |
| ARM 최적화 | NEON SIMD, KleidiAI 마이크로커널 |
| 양자화 | 1.5-bit ~ 8-bit 지원 (Q2_K, Q3_K, Q4_K_M, Q5_K_M, Q6_K, Q8_0 등) |
| 모델 포맷 | GGUF |
| 특징 | 종속성 없는 순수 C/C++, RISC-V/ARM/x86 모두 지원 |

**설치 (Raspberry Pi OS 64-bit Bookworm):**

```bash
# 필수 빌드 도구
sudo apt update && sudo apt install -y cmake gcc g++ git

# 빌드
git clone https://github.com/ggml-org/llama.cpp
cd llama.cpp
cmake -B build -DGGML_CPU_KLEIDIAI=ON  # ARM KleidiAI 최적화 활성화
cmake --build build --config Release -j$(nproc)

# 실행 예시
./build/bin/llama-cli -m model.gguf -p "안녕하세요" -n 256
./build/bin/llama-server -m model.gguf --host 0.0.0.0 --port 8080  # OpenAI 호환 API 서버
```

**RPi에서 KleidiAI 활성화 시 이점:**
- ARM dotprod, int8mm 명령어 활용으로 Cortex-A76에서 추론 속도 약 10~30% 향상
- SME(Scalable Matrix Extension) 지원 코어에서는 추가 가속 (RPi 5는 SME 미지원)

### 3.2 Ollama

| 항목 | 내용 |
|------|------|
| 저장소 | https://github.com/ollama/ollama |
| 최신 버전 | v0.23.2 (2026-05-07) |
| 라이선스 | MIT |
| 언어 | Go + C (내부적으로 llama.cpp 사용) |
| 지원 아키텍처 | linux/arm64 공식 지원 |
| 모델 관리 | 자동 다운로드, GGUF 호환 |

**설치 (RPi 64-bit):**

```bash
curl -fsSL https://ollama.com/install.sh | sh

# 모델 실행
ollama run qwen3:1.7b
ollama run llama3.2:3b
ollama run gemma3:4b

# API 서버 (기본 11434 포트)
ollama serve
```

**장점:** 설치와 모델 관리가 매우 간편, OpenAI 호환 API 자동 제공  
**단점:** llama.cpp 대비 세부 튜닝 불가(스레드 수, KV 캐시 등), 메모리 오버헤드 약간 더 큼

### 3.3 기타 프레임워크

| 프레임워크 | 특징 | RPi 적합도 |
|-----------|------|-----------|
| **MLC-LLM** | TVM 컴파일 기반, Android/ARM 지원 | 중간 (빌드 복잡) |
| **ONNX Runtime** | Microsoft, ONNX 포맷 | 중간 (양자화 모델 필요) |
| **whisper.cpp** | 음성 인식 전용 (LLM 아님) | 높음 (RPi에서 실용적) |
| **Transformers (PyTorch)** | HuggingFace 표준 | 낮음 (RAM/성능 요구 과다) |

### 3.4 프레임워크 선택 권장사항

```
최대 성능/제어 → llama.cpp (직접 빌드)
간편한 설치/관리 → Ollama
특정 모델 실험 → llama.cpp + 커스텀 GGUF
```

---

## 4. 실제 성능 지표

아래 수치는 **Raspberry Pi 5 (8GB, Cortex-A76 @ 2.4GHz)** 에서 **llama.cpp**로 **Q4_K_M 양자화 모델**을 실행한 커뮤니티 벤치마크 평균치다. 프롬프트 길이와 컨텍스트 크기에 따라 실제 성능은 달라질 수 있다.

### 4.1 RPi 5 (8GB) 성능

| 모델 | 파라미터 | 토큰/초 (tok/s) | 프롬프트 처리 | 비고 |
|------|---------|-----------------|-------------|------|
| Qwen3-0.6B Q4 | 0.6B | ~18-22 tok/s | 빠름 | 쾌적한 체감 속도 |
| Llama 3.2-1B Q4 | 1.2B | ~13-17 tok/s | 빠름 | 실용적 |
| Qwen3-1.7B Q4 | 1.7B | ~9-13 tok/s | 양호 | 읽기 가능한 속도 |
| SmolLM2-1.7B Q4 | 1.7B | ~9-12 tok/s | 양호 | |
| Qwen2.5-3B Q4 | 3.1B | ~5-8 tok/s | 보통 | 느린 체감, 사용 가능 |
| Llama 3.2-3B Q4 | 3.2B | ~5-7 tok/s | 보통 | |
| Gemma 3-4B Q4 | 4.0B | ~3-5 tok/s | 느림 | 인내심 필요 |
| Qwen3-4B Q4 | 4.0B | ~3-5 tok/s | 느림 | |
| Mistral-7B Q4 | 7.2B | ~1-2 tok/s | 매우 느림 | swap 사용 시 더 느림 |
| Llama-3.1-8B Q4 | 8.0B | ~0.5-1.5 tok/s | 매우 느림 | 사실상 실용 불가 |

### 4.2 RPi 5 (4GB) 성능

| 모델 | 토큰/초 | 비고 |
|------|---------|------|
| Qwen3-0.6B Q4 | ~18-22 tok/s | RAM 충분 |
| Llama 3.2-1B Q4 | ~13-17 tok/s | RAM 충분 |
| Qwen3-1.7B Q4 | ~9-13 tok/s | RAM 충분 |
| Qwen2.5-3B Q4 | ~5-8 tok/s | RAM 한계 근접 |
| 4B+ 모델 | 실행 불가/불안정 | RAM 부족으로 OOM |

### 4.3 RPi 4 (8GB, Cortex-A72 @ 1.5GHz) 성능

| 모델 | 토큰/초 | 비고 |
|------|---------|------|
| Qwen3-0.6B Q4 | ~8-12 tok/s | 사용 가능 |
| Llama 3.2-1B Q4 | ~5-8 tok/s | 사용 가능 |
| Qwen3-1.7B Q4 | ~3-5 tok/s | 느리지만 사용 가능 |
| 3B+ 모델 | ~2-3 tok/s | 실용성 한계 |

### 4.4 참고: 컨텍스트 길이와 메모리

| 컨텍스트 길이 | KV 캐시 추가 메모리 (3B 모델) | KV 캐시 추가 메모리 (7B 모델) |
|--------------|---------------------------|---------------------------|
| 512 tokens | ~40 MB | ~100 MB |
| 2048 tokens | ~160 MB | ~400 MB |
| 4096 tokens | ~320 MB | ~800 MB |
| 8192 tokens | ~640 MB | ~1.6 GB |

> 긴 컨텍스트는 RAM을 크게 소모하므로, RPi에서는 `--ctx-size`를 1024~2048 정도로 제한하는 것이 좋다.

---

## 5. 권장 하드웨어 사양

### 5.1 목적별 권장 구성

#### 최소 사양 (학습/실험용)

```
보드:  Raspberry Pi 4 Model B 4GB
CPU:  BCM2711, Cortex-A72 4코어 @ 1.5GHz
RAM:  4 GB
저장: 32GB microSD (Class 10 / A2)
모델: Qwen3-0.6B, Llama 3.2-1B
예상 성능: 5~12 tok/s
```

#### 권장 사양 (실용적 사용)

```
보드:  Raspberry Pi 5 8GB
CPU:  BCM2712, Cortex-A76 4코어 @ 2.4GHz
RAM:  8 GB
저장: 128GB USB 3.0 SSD 또는 NVMe HAT
쿨링: 방열판 + 활냉각 팬 (필수, CPU 온도 쓰로틀링 방지)
모델: Qwen3-1.7B, Qwen2.5-3B, Llama 3.2-3B
예상 성능: 5~13 tok/s
```

#### 고급 사양 (최대 성능)

```
보드:  Raspberry Pi Compute Module 5 16GB + IO 보드
CPU:  BCM2712, Cortex-A76 4코어 @ 2.4GHz
RAM:  16 GB
저장: 256GB NVMe SSD (PCIe 2.0 x1)
쿨링: 방열판 + 활냉각 팬 + 케이스
모델: Qwen3-4B, Gemma 3-4B (비전), 심지어 7B Q4
예상 성능: 3~13 tok/s (모델 크기에 따라)
```

### 5.2 주의사항

| 항목 | 권장/비권장 | 이유 |
|------|-----------|------|
| OS | Raspberry Pi OS 64-bit (Bookworm) | 32-bit OS는 RAM 4GB 제한 |
| 저장소 | USB SSD / NVMe | SD 카드는 모델 로딩 10배 느림 |
| 전원 | 공식 27W USB-C PD 전원 어댑터 | 전력 부족 시 CPU 쓰로틀링/불안정 |
| 쿨링 | 방열판 + 팬 (필수) | 80°C 이상 시 CPU 클럭 강하 |
| swap | zram 또는 USB SSD swap (1~2GB) | 8GB RAM에서 4B+ 모델 실행 시 도움 |
| 네트워크 | 이더넷 또는 Wi-Fi | API 서버 운영 시 필요 |

---

## 6. 결론 및 권장사항

### 6.1 결론

2026년 현재 라즈베리파이에서의 로컬 LLM 실행은 **실험 단계를 넘어 실용적 수준**에 도달했다. 특히 RPi 5와 3B 이하 양자화 모델의 조합은 초당 5~13 토큰의 속도로, 실시간 대화가 가능한 수준이다. 다만 7B 이상 모델은 RAM과 CPU 성능의 한계로 인해 실질적인 사용이 어렵다.

### 6.2 권장사항

#### 모델 선택

1. **한국어 중심 사용자**: **Qwen3-1.7B** (Q4_K_M) — 한국어 품질이 가장 우수, thinking mode 지원
2. **영어 위주 / 가벼운 사용**: **Llama 3.2-3B** (Q4_K_M) — 안정적이고 검증된 모델
3. **비전(이미지) 인식 필요**: **Gemma 3-4B-IT** (Q4_K_M) — 멀티모달 지원, RPi 5 8GB 필수
4. **최고 속도 / 임베디드**: **Qwen3-0.6B** (Q4_K_M) — 초고속 응답, 품질은 제한적

#### 프레임워크 선택

1. **최초 도입 / 간편 사용**: **Ollama** — 원커맨드 설치, 모델 자동 관리
2. **성능 최적화 / 세부 제어**: **llama.cpp** (KleidiAI 활성화 빌드) — 약 10~30% 성능 향상

#### 하드웨어 구매 조언

- **새로 구매하는 경우**: RPi 5 8GB + 공식 전원 어댑터 + NVMe HAT(또는 USB SSD) + 쿨링 팬
- **RPi 4 8GB를 이미 보유한 경우**: 1.7B 이하 모델로 충분히 활용 가능, 업그레이드 불필요
- **CM5 16GB**: 4B 모델을 RAM 여유 있게 실행하고 싶은 경우 고려. 단 가격/복잡도가 높음

#### 운영 팁

- `llama-server` 또는 `ollama serve`로 API 서버를 띄우고 다른 기기에서 네트워크로 접속하는 방식이 실용적
- 컨텍스트 길이를 1024~2048으로 제한하여 RAM 절약
- Q4_K_M 양자화가 품질과 크기의 최적 균형점. Q3 이하는 품질 저하가 체감됨
- 장시간 실행 시 CPU 온도 모니터링 필수 (`vcgencmd measure_temp`)

### 6.3 한계 및 향후 전망

- **현재 한계**: 7B+ 모델의 실용적 실행은 어려움, 스트리밍 속도가 데스크톱 대비 현저히 느림
- **단기 전망**: 더 효율적인 소형 모델(0.5~2B)의 품질 향상이 계속될 것
- **중기 전망**: ARM KleidiAI/SME 최적화가 지속 개선되어 동일 하드웨어에서 속도 향상 기대
- **하드웨어 전망**: 라즈베리파이 차기 모델에서 코어 수 증가 및 RAM 확장 시 7B+ 모델 실용화 가능

---

## 부록: 빠른 시작 가이드 (Raspberry Pi 5 8GB)

```bash
# 1. 시스템 업데이트
sudo apt update && sudo apt upgrade -y

# 2. Ollama 설치 (가장 간편한 방법)
curl -fsSL https://ollama.com/install.sh | sh

# 3. 한국어 모델 다운로드 및 실행
ollama run qwen3:1.7b

# 또는 llama.cpp 직접 빌드 (고급)
sudo apt install -y cmake gcc g++ git
git clone https://github.com/ggml-org/llama.cpp
cd llama.cpp
cmake -B build -DGGML_CPU_KLEIDIAI=ON
cmake --build build --config Release -j4

# GGUF 모델 다운로드 (HuggingFace)
# 예: https://huggingface.co/Qwen/Qwen3-1.7B-GGUF
wget https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/main/qwen3-1.7b-q4_k_m.gguf

# 실행
./build/bin/llama-cli -m qwen3-1.7b-q4_k_m.gguf \
  --ctx-size 2048 -t 4 -ngl 0 -n 256 -p "한국의 수도는?"

# API 서버 모드
./build/bin/llama-server -m qwen3-1.7b-q4_k_m.gguf \
  --host 0.0.0.0 --port 8080 --ctx-size 2048 -t 4 -ngl 0
```

---

## 참고 자료

- [llama.cpp GitHub](https://github.com/ggml-org/llama.cpp) — b9073, 2026-05-08
- [Ollama GitHub](https://github.com/ollama/ollama) — v0.23.2, 2026-05-07
- [ARM KleidiAI 문서](https://developer.arm.com/documentation/109935/latest)
- [HuggingFace Model Hub](https://huggingface.co/models) — GGUF 양자화 모델 검색
- [Raspberry Pi 공식 제품 페이지](https://www.raspberrypi.com/products/)
