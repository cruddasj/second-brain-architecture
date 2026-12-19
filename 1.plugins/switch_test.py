"""Synthetic two-transport smoke test. Only --live opens connections."""
import argparse
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "2.core/scripts"))
import agent_interface as api
from test_agent_interface import NOTE, SwitchTests

ADAPTERS = ("local-llm", "openai-compatible")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def send(name, body):
    local = name == ADAPTERS[0]
    url = os.environ["LOCAL_CHAT_URL" if local else "HOSTED_CHAT_URL"]
    parts = urlsplit(url)
    if (parts.username is not None or parts.password is not None or not parts.hostname
            or parts.query or parts.fragment):
        raise ValueError("Expected a plain endpoint")
    headers = {"Content-Type": "application/json"}
    if local:
        if parts.scheme != "http" or parts.hostname not in ("127.0.0.1", "::1"):
            raise ValueError("Expected loopback")
    else:
        if parts.scheme != "https":
            raise ValueError("Expected HTTPS")
        headers["Authorization"] = "Bearer " + os.environ["HOSTED_CHAT_KEY"]
    request = Request(url, body, headers)
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=45) as response:
        return json.loads(response.read(65536))


def answer(name, model, transport, repo, revision, source):
    manifest = api.Manifest.model_validate_json((HERE / name / "capabilities.json").read_bytes())
    gate = api.preflight(repo, revision, ["read"], manifest, "core.run_task")
    if isinstance(gate, api.Response):
        raise ValueError(gate.status)
    request = api.Run(version="1", revision=revision, operation="core.run_task", task_id="answer",
                      instruction='Return JSON only {"text":"<status>","citations":["<source path>"]}. '
                                  'What is the synthetic status?',
                      sources={NOTE: source}, max_context_chars=4096)
    message = api.pack(request, manifest, synthetic=True)
    if isinstance(message, api.Response):
        raise ValueError(message.status)
    data = dict(model=model, messages=[dict(role="user", content=message)], stream=False)
    if name == ADAPTERS[0]:
        data["format"] = "json"
    body = json.dumps(data)
    if len(body) > min(request.max_context_chars, manifest.data_policy.max_context_chars):
        raise ValueError("Payload too large")
    result = transport(name, body.encode())
    reply = result["message"] if name == ADAPTERS[0] else result["choices"][0]["message"]
    evidence = api.Evidence.model_validate_json(reply["content"])
    api.Interface(manifest=manifest, request=request, response=evidence)
    if evidence.text.strip().lower() != "ready" or evidence.citations != [NOTE]:
        raise ValueError("Incorrect or unsupported answer")


def mock(name, body):
    payload = json.loads(body)
    request = api.Run.model_validate_json(payload["messages"][0]["content"])
    status = request.sources[NOTE].split("] ")[1]
    reply = {"content": json.dumps(dict(text=status, citations=list(request.sources)))}
    if name == ADAPTERS[0]:
        if payload["format"] != "json":
            raise ValueError("Missing local format")
        return {"message": reply}
    return {"choices": [{"message": reply}]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()
    fixture = SwitchTests()
    try:
        fixture.setUp()
        revision = fixture.save_note()
        note = fixture.git("show", revision + ":" + NOTE)
        source = next(line for line in note.splitlines() if line.startswith("- [state:"))
        if source != "- [state:synthetic-status] Ready":
            sys.exit("Unexpected synthetic evidence")
        for name, variable in zip(ADAPTERS, ("LOCAL_CHAT_MODEL", "HOSTED_CHAT_MODEL")):
            try:
                answer(name, os.environ[variable] if args.live else "fixture", send if args.live else mock,
                       fixture.repo, revision, source)
            except Exception:
                sys.exit(f"{name} failed. Check configuration, policy, service and response shape.")
            print(name, "live" if args.live else "mock", "cited answer passed")
    finally:
        fixture.doCleanups()
