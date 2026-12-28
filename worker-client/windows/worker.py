"""AI Hub Windows Worker.

Outbound HTTPS only: registers once with a registration token, then
heartbeats, long-polls for tasks, executes them locally (echo / Hermes CLI),
and reports results back to the AI Hub server.

Requires Python 3.10+ (stdlib only).
"""

from __future__ import annotations

import http.client
import json
import os
import platform
import shutil
import socket
import ssl
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

BASE_DIR = Path(__file__).resolve().parent
CONFIG_PATH = BASE_DIR / "config.json"
STATE_PATH = BASE_DIR / "state.json"

HEARTBEAT_INTERVAL = 20
TASK_HEARTBEAT_INTERVAL = 15
CLAIM_WAIT_SECONDS = 20
HTTP_TIMEOUT = 60
HTTP_ATTEMPTS = 3

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")


def log(message: str) -> None:
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{stamp}] {message}", flush=True)


def load_config() -> dict[str, Any]:
    if not CONFIG_PATH.exists():
        log(f"config.json not found at {CONFIG_PATH}; copy config.example.json first")
        sys.exit(1)

    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    if not config.get("baseUrl"):
        log("config.baseUrl is required")
        sys.exit(1)
    if not config.get("registrationToken"):
        log("config.registrationToken is required")
        sys.exit(1)

    config["baseUrl"] = str(config["baseUrl"]).rstrip("/")
    config.setdefault("name", socket.gethostname())
    config.setdefault("capabilities", ["echo", "hermes"])
    config.setdefault("hermes_command", ["hermes", "chat", "-q"])
    return config


def load_state() -> dict[str, Any]:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    return {}


def save_state(state: dict[str, Any]) -> None:
    STATE_PATH.write_text(json.dumps(state, indent=2), encoding="utf-8")


class HttpClient:
    """Keep-alive HTTP client with reconnect + retry on transient errors."""

    def __init__(self, base_url: str, timeout: int = HTTP_TIMEOUT) -> None:
        parts = urlsplit(base_url)
        self.scheme = parts.scheme or "https"
        self.host = parts.hostname or "localhost"
        self.port = parts.port or (443 if self.scheme == "https" else 80)
        self.base_path = parts.path.rstrip("/")
        self.timeout = timeout
        self.connection: http.client.HTTPConnection | None = None

    def _connect(self) -> http.client.HTTPConnection:
        if self.scheme == "https":
            return http.client.HTTPSConnection(
                self.host, self.port, timeout=self.timeout, context=ssl.create_default_context()
            )
        return http.client.HTTPConnection(self.host, self.port, timeout=self.timeout)

    def _reset(self) -> None:
        if self.connection is not None:
            try:
                self.connection.close()
            except Exception:  # noqa: BLE001 - best effort
                pass
        self.connection = None

    def request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        token: str | None = None,
        attempts: int = HTTP_ATTEMPTS,
    ) -> tuple[int, dict[str, Any]]:
        data = None
        headers = {"Accept": "application/json", "Connection": "keep-alive"}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = f"Bearer {token}"

        last_error: Exception | None = None
        for attempt in range(1, attempts + 1):
            try:
                if self.connection is None:
                    self.connection = self._connect()
                self.connection.request(method, self.base_path + path, body=data, headers=headers)
                response = self.connection.getresponse()
                body = response.read().decode("utf-8", errors="replace")
                try:
                    parsed = json.loads(body) if body else {}
                except ValueError:
                    parsed = {"statusMessage": body}
                return response.status, parsed
            except (http.client.HTTPException, OSError) as error:
                last_error = error
                self._reset()
                if attempt < attempts:
                    time.sleep(attempt)

        raise RuntimeError(f"request failed after {attempts} attempts: {method} {path}: {last_error}")


class Worker:
    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.state = load_state()
        self.http = HttpClient(config["baseUrl"])

    # --- API helpers -----------------------------------------------------

    def api(self, method: str, path: str, payload: dict[str, Any] | None = None) -> tuple[int, dict[str, Any]]:
        status, data = self.http.request(method, path, payload, token=self.state.get("workerToken"))
        if status == 401:
            # Token revoked/expired: re-register once with the registration token.
            log("worker token rejected; re-registering")
            self.register()
            status, data = self.http.request(method, path, payload, token=self.state.get("workerToken"))
        return status, data

    def register(self) -> None:
        payload = {
            "registrationToken": self.config["registrationToken"],
            "name": self.config["name"],
            "hostname": socket.gethostname(),
            "os": platform.system(),
            "arch": platform.machine(),
            "capabilities": self.config["capabilities"],
        }
        status, data = self.http.request("POST", "/api/v1/worker/register", payload)
        if status != 200:
            raise RuntimeError(f"register failed ({status}): {data}")

        self.state = {
            "deviceId": data["device"]["id"],
            "workerToken": data["workerToken"],
        }
        save_state(self.state)
        log(f"registered device {data['device']['name']} ({data['device']['id']})")

    def ensure_registered(self) -> None:
        if not self.state.get("workerToken"):
            self.register()

    # --- Protocol --------------------------------------------------------

    def heartbeat(self) -> None:
        status, data = self.api("POST", "/api/v1/worker/heartbeat", {"capabilities": self.config["capabilities"]})
        if status != 200:
            raise RuntimeError(f"heartbeat failed ({status}): {data}")

    def claim(self) -> dict[str, Any] | None:
        status, data = self.api(
            "POST",
            "/api/v1/worker/tasks/claim",
            {"waitSeconds": CLAIM_WAIT_SECONDS, "capabilities": self.config["capabilities"]},
        )
        if status != 200:
            raise RuntimeError(f"claim failed ({status}): {data}")
        return data.get("task")

    # --- Execution -------------------------------------------------------

    def execute(self, task: dict[str, Any]) -> dict[str, Any] | None:
        """Run the task. Returns result dict, or None if cancelled."""
        task_input = task.get("input") or {}
        if isinstance(task_input, str):
            try:
                task_input = json.loads(task_input)
            except ValueError:
                task_input = {}

        executor = task_input.get("executor") or "echo"
        prompt = str(task_input.get("prompt") or "")

        if executor == "echo":
            return {
                "echo": prompt,
                "hostname": socket.gethostname(),
                "executedAt": datetime.now(timezone.utc).isoformat(),
            }

        if executor == "hermes":
            if not prompt:
                raise ValueError("prompt is empty")
            return self.run_hermes(task["id"], prompt)

        raise ValueError(f"unknown executor: {executor}")

    def run_hermes(self, task_id: str, prompt: str) -> dict[str, Any] | None:
        command = list(self.config.get("hermes_command") or ["hermes", "chat", "-q"])
        executable = shutil.which(command[0])
        if executable is None:
            raise RuntimeError(f"Hermes CLI not found: {command[0]} (install Hermes Desktop or set hermes_command)")

        command[0] = executable
        if os.name == "nt" and executable.lower().endswith((".cmd", ".bat")):
            command = ["cmd", "/c", *command]
        command.append(prompt)

        process = subprocess.Popen(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        last_beat = time.monotonic()
        while process.poll() is None:
            time.sleep(1)
            if time.monotonic() - last_beat >= TASK_HEARTBEAT_INTERVAL:
                last_beat = time.monotonic()
                try:
                    status, data = self.api("POST", f"/api/v1/worker/tasks/{task_id}/heartbeat", {})
                except Exception as error:  # noqa: BLE001 - keep running, retry next beat
                    log(f"task heartbeat error: {error}")
                    continue
                if status == 200 and data.get("status") == "cancelled":
                    log(f"task {task_id} cancelled; stopping hermes")
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill()
                    return None

        stdout, stderr = process.communicate(timeout=10)
        if process.returncode != 0:
            detail = (stderr or "").strip()[:2000]
            raise RuntimeError(f"hermes exited with code {process.returncode}: {detail}")
        return {"output": (stdout or "").strip()}

    def run_task(self, task: dict[str, Any]) -> None:
        task_id = task["id"]
        log(f"task {task_id} claimed: {task.get('title')}")

        status, data = self.api("POST", f"/api/v1/worker/tasks/{task_id}/start", {})
        if status == 409:
            log(f"task {task_id} no longer claimable: {data}")
            return
        if status != 200:
            log(f"task {task_id} start failed ({status}): {data}")
            return

        try:
            result = self.execute(task)
        except Exception as error:  # noqa: BLE001 - report every failure to the server
            log(f"task {task_id} failed: {error}")
            self.api("POST", f"/api/v1/worker/tasks/{task_id}/fail", {"error": str(error), "retryable": True})
            return

        if result is None:
            self.api("POST", f"/api/v1/worker/tasks/{task_id}/cancelled", {})
            log(f"task {task_id} cancelled")
            return

        status, data = self.api("POST", f"/api/v1/worker/tasks/{task_id}/complete", {"result": result})
        log(f"task {task_id} completed ({status})")

    # --- Main loop -------------------------------------------------------

    def run_forever(self) -> None:
        while True:
            try:
                self.ensure_registered()
                break
            except Exception as error:  # noqa: BLE001 - keep retrying registration
                log(f"register error: {error}")
                time.sleep(5)

        log(f"worker '{self.config['name']}' connected to {self.config['baseUrl']}")

        last_heartbeat = 0.0
        while True:
            now = time.monotonic()
            if now - last_heartbeat >= HEARTBEAT_INTERVAL:
                try:
                    self.heartbeat()
                    last_heartbeat = now
                except Exception as error:  # noqa: BLE001 - keep retrying
                    log(f"heartbeat error: {error}")
                    time.sleep(5)
                    continue

            try:
                task = self.claim()
            except Exception as error:  # noqa: BLE001 - keep retrying
                log(f"claim error: {error}")
                time.sleep(5)
                continue

            if task is None:
                continue

            self.run_task(task)


def main() -> None:
    config = load_config()
    Worker(config).run_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        log("stopped by user")
