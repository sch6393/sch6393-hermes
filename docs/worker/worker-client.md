# Windows PC Worker 클라이언트

`worker-client/windows/` — Windows PC를 AI Hub Worker로 연결하는 단일 파이썬 파일(`worker.py`).
Python 3.10+ 표준 라이브러리만 사용한다(설치 패키지 없음). 사용법 요약은
[`worker-client/windows/README.md`](../../worker-client/windows/README.md)에도 있다.

## 파일

| 파일 | 설명 |
|---|---|
| `worker.py` | 등록·heartbeat·claim·실행·보고 루프 |
| `config.example.json` | 설정 템플릿 → `config.json`으로 복사 (gitignore) |
| `state.json` | 등록 결과(`deviceId`, `workerToken`) — 자동 생성 (gitignore, 비밀값 포함) |

## 설정 (`config.json`)

```json
{
  "baseUrl": "https://sch6393-hermes.fly.dev",
  "registrationToken": "<WORKER_REGISTRATION_TOKEN 값>",
  "name": "my-windows-pc",
  "capabilities": ["echo", "hermes"],
  "hermes_command": ["C:\\Users\\sch6393\\AppData\\Local\\Programs\\Hermes Go\\runtime\\bin\\hermes.exe", "chat", "-q"]
}
```

| 키 | 필수 | 설명 |
|---|---|---|
| `baseUrl` | 필수 | Hub 주소 (로컬 `http://localhost:3000`, 배포 `https://sch6393-hermes.fly.dev`) |
| `registrationToken` | 필수 | 서버 `WORKER_REGISTRATION_TOKEN`과 동일 |
| `name` | 기본 호스트명 | 장치 이름 (사용자 내 유니크) |
| `capabilities` | 기본 `["echo","hermes"]` | 이 PC가 수행할 executor 목록 |
| `hermes_command` | 기본 `["hermes","chat","-q"]` | `hermes` executor가 실행할 명령 (프롬프트가 마지막 인자로 추가됨) |

## 실행

```powershell
cd worker-client\windows
py -3 worker.py        # 또는 python worker.py
```

- 첫 실행 시 `POST /api/v1/worker/register`(등록 토큰) → `workerToken`을 `state.json`에 저장.
- 이후 `state.json`으로 동작. 서버가 토큰을 거절(401 — 해지·만료)하면 자동으로 재등록한다.
- Ctrl+C로 종료.

## 내부 동작

| 동작 | 값 |
|---|---|
| Worker heartbeat | 20초 |
| Claim long-poll | `waitSeconds: 20` (요청 타임아웃 50초) |
| 실행 중 task heartbeat | 15초마다 → 응답 `status === 'cancelled'`면 프로세스 종료 후 `/cancelled` 보고 |
| HTTP 클라이언트 | `http.client` keep-alive 재사용, 오류 시 재연결 + 최대 3회 시도(1s, 2s 백오프) |

> urllib(`Connection: close`)는 일부 Windows 환경에서 간헐적으로 connection reset이 나서 keep-alive `http.client`로 구현했다.

### Executor

| executor | 동작 | 결과 |
|---|---|---|
| `echo` | 입력 `prompt`를 그대로 반환 | `{ echo, hostname, executedAt }` |
| `hermes` | `hermes_command + [prompt]` 서브프로세스 실행(PATH에 없으면 오류). Windows `.cmd`/`.bat`는 `cmd /c`로 감싼다 | 성공: `{ output: stdout }` / 비정상 종료: 실패 보고 |

- 실행 중 예외·비정상 종료는 `POST .../fail { error, retryable: true }` → 서버가 backoff 후 재시도.
- 알 수 없는 executor도 실패로 보고한다(서버에서 재시도 후 최대 시도 초과 시 failed).

## Hermes CLI 위치

Hermes Desktop(또는 Hermes Go 런타임)이 설치되어 있으면 `hermes.exe`가 다음 위치에 있다:

```
C:\Users\<user>\AppData\Local\Programs\Hermes Go\runtime\bin\hermes.exe
```

`hermes`가 PATH에 없으면 `hermes_command`에 전체 경로를 넣는다. `echo` executor는 이 경로 없이도 동작한다.

## 관련 문서

- [Worker 프로토콜](../backend/worker-protocol.md) — 서버 측 규칙·상태 기계·토큰
- [운영/배포](../operations/deployment.md) · [트러블슈팅](../operations/troubleshooting.md)
