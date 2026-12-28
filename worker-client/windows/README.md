# AI Hub Windows Worker

Windows PC를 AI Hub의 Worker로 연결하는 클라이언트 (Python 3.10+, 표준 라이브러리만 사용).

- Outbound HTTPS만 사용 (PC에 포트 개방 없음)
- 20초 Heartbeat, 20초 Long-poll Claim, 90초 Lease (서버가 만료 복구)
- Executor
  - `echo`: 연결 테스트용 (입력 메시지를 그대로 반환)
  - `hermes`: PC에 설치된 Hermes CLI를 실행 (`hermes chat -q "<prompt>"`)

## 사용법

1. Python 3.10+ 설치
2. `config.example.json`을 `config.json`으로 복사하고 `baseUrl`, `registrationToken`, `name`을 채운다
3. 실행:

```powershell
cd worker-client\windows
python worker.py
```

- 최초 실행 시 `POST /api/v1/worker/register`로 Worker Token을 받아 `state.json`에 저장한다 (이후 재등록 불필요).
- 서버에서 Worker를 폐기하면 다음 요청에서 401을 받고 자동으로 재등록한다.
- Hermes Desktop이 설치되어 있으면 `hermes` 명령이 PATH에 노출된다. 경로가 다르면 `hermes_command`를 조정한다.
- `state.json` / `config.json`은 비밀값을 포함하므로 커밋하지 않는다.
