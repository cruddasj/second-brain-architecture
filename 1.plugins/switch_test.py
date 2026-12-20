"""Synthetic two-transport smoke test. Only --live contacts supplied services."""
import argparse
from contextlib import contextmanager
from datetime import date
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "2.core/scripts"))
import agent_interface as api
from test_agent_interface import NOTE, SwitchTests, adapter
from test_check_second_brain_fixtures import ValidatorRepositoryFixtureTests

ADAPTERS = ("local-llm", "openai-compatible")


TASKS = {
    "answer": ("What is the synthetic status? Give one word.", "Ready"),
    "summarise": ("Summarise the record as 'Status: <value>'.", "Status: Ready"),
    "extract": ("Extract the state key without brackets or prefix.", "synthetic-status"),
}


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
    return post(url, body, headers)


def post(url, body, headers):
    request = Request(url, body, headers)
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=45) as response:
        return json.loads(response.read(65536))


def exercise(name, model, transport, repo, revision, source, task):
    manifest = api.Manifest.model_validate_json((HERE / name / "capabilities.json").read_bytes())
    gate = api.preflight(repo, revision, ["read"], manifest, "core.run_task")
    if isinstance(gate, api.Response):
        raise ValueError(gate.status)
    prompt, expected = TASKS[task]
    request = api.Run(version="1", revision=revision, operation="core.run_task", task_id=task,
                      instruction='Return JSON only {"text":"<result>","citations":["<source path>"]}. '
                                  + prompt, sources={NOTE: source}, max_context_chars=4096)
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
    if result.get("model") != model:
        raise ValueError("Model identity mismatch")
    reply = result["message"] if name == ADAPTERS[0] else result["choices"][0]["message"]
    evidence = api.Evidence.model_validate_json(reply["content"])
    api.Interface(manifest=manifest, request=request, response=evidence)
    if evidence.text.strip() != expected or evidence.citations != [NOTE]:
        raise ValueError("Incorrect or unsupported answer")
    return evidence


class Stub(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        request = api.Run.model_validate_json(payload["messages"][0]["content"])
        source = request.sources[NOTE]
        key, status = source.removeprefix("- [state:").split("] ")
        result = {"answer": status, "summarise": "Status: " + status, "extract": key}
        reply = {"content": json.dumps(dict(text=result[request.task_id], citations=[NOTE]))}
        if self.path == "/api/chat" and payload.get("format") == "json":
            data = {"message": reply}
        elif self.path == "/chat/completions" and "format" not in payload:
            data = {"choices": [{"message": reply}]}
        else:
            self.send_error(400)
            return
        data["model"] = payload["model"]
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps(data).encode())


@contextmanager
def transport(live):
    if live:
        yield send
        return
    with HTTPServer(("127.0.0.1", 0), Stub) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()

        def local(name, body):
            mapping = json.loads((HERE / name / "capabilities.json").read_text())
            route = mapping["operations"]["core.run_task"]
            return post(f"http://127.0.0.1:{server.server_port}{route}", body,
                        {"Content-Type": "application/json"})

        try:
            yield local
        finally:
            server.shutdown()
            thread.join()


def prepare(fixture, name, model):
    # Install a disposable mapping in this synthetic instance only.
    registration = next(entry for entry in json.loads((HERE / "plugin-registry.json").read_text())["plugins"]
                        if entry["path"] == name)
    uid = registration["id"]
    manifest = json.loads((HERE / name / "capabilities.json").read_text())
    manifest["models"] = {"m1": model}
    write = fixture.fixture.write
    write("1.plugins/plugin-registry.json", json.dumps({"plugins": [registration]}))
    write(f"1.plugins/{name}/README.md", f"# Synthetic adapter\n\n{uid}\n")
    write(f"1.plugins/{name}/capabilities.json", json.dumps(manifest))
    fixture.git("add", "1.plugins")
    fixture.git("commit", "-qm", "test: configure temporary model mapping")
    fixture.git("push", "../remote", "main")
    fixture.base = fixture.head()
    return uid


def propose_and_save(fixture, revision, uid, summary):
    # The host checks the exact expected output before constructing a proposal.
    # The remote adapter has no Git credentials, file access or write operations.
    host = adapter()
    path = "2.core/knowledge/summary.md"
    proposal = api.Proposal(version="1", revision=revision, operation="core.propose_change",
                            path=path, content=summary.text)
    gate = api.preflight(fixture.repo, revision, ["new-record"], host,
                         proposal.operation, authorised=True)
    if isinstance(gate, api.Response):
        raise ValueError(gate.reason)
    tx = "b60879ef-3745-44bb-8544-10e4aacc5b8b"
    today = date.today().isoformat()
    record = fixture.fixture.add_knowledge("summary",
        f"## Current state\n\n- [state:summary-status] {proposal.content}\n"
        f"  - Effective: {today}\n  - Last confirmed: {today}\n"
        f"  - Source: [Synthetic record](synthetic.md)\n  - Transaction: {tx}\n\n## Event log\n")
    record.write_text(record.read_text().replace("updated: 2026-01-01", f"""updated: {today}
record_id: 7e13a529-23ad-4e25-b5f9-94d6810adc24
origin: generated
generated_by:
  plugin_id: {uid}
  model_id: m1
  template: summarise/v1
  generated_on: {today}"""))
    log = fixture.repo / "2.core/system/activity-log.md"
    entry = ValidatorRepositoryFixtureTests().transaction_log(tx, paths=path + ", 2.core/index.md")
    log.write_text(log.read_text().replace("# Log\n", "# Log\n\n" + entry.replace("2026-01-01", today)))
    fixture.git("add", "2.core")
    tree = fixture.git("write-tree")
    api.Interface(manifest=host, request=proposal, response=api.Proposed(proposal_id=tree))
    request = api.Persist(version="1", revision=revision, operation="core.persist_change", proposal_id=tree)
    denied = fixture.save(request, None, authorised=False)
    fixture.assertEqual(denied.status, "blocked")
    fixture.assertEqual(fixture.head(), revision)

    def publish(base, reviewed):
        fixture.assertEqual((base, reviewed), (fixture.head(), fixture.git("write-tree")))
        fixture.git("commit", "-qm", "test: store validated synthetic summary")
        fixture.git("push", "../remote", "main")
        return fixture.head()

    saved = fixture.save(request, publish)
    fixture.assertEqual(saved.canonical_revision, fixture.head())
    fixture.assertIn(summary.text, fixture.git("show", saved.canonical_revision + ":" + path))


def run(name, model, dispatch):
    fixture = SwitchTests()
    try:
        fixture.setUp()
        uid = prepare(fixture, name, model)
        revision = fixture.save_note()
        note = fixture.git("show", revision + ":" + NOTE)
        source = next(line for line in note.splitlines() if line.startswith("- [state:"))
        if source != "- [state:synthetic-status] Ready":
            raise ValueError("Unexpected synthetic evidence")
        results = {task: exercise(name, model, dispatch, fixture.repo, revision, source, task)
                   for task in TASKS}
        fixture.assertEqual(fixture.head(), revision)
        fixture.assertEqual(fixture.git("status", "--porcelain"), "")
        propose_and_save(fixture, revision, uid, results["summarise"])
    finally:
        fixture.doCleanups()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--live", action="store_true")
    mode.add_argument("--if-installed", action="store_true")
    args = parser.parse_args()
    if args.if_installed and any(not (HERE / name).exists() for name in ADAPTERS):
        print("Skipping switch test because a reference adapter is absent.")
        sys.exit(0)
    with transport(args.live) as dispatch:
        for name, variable in zip(ADAPTERS, ("LOCAL_CHAT_MODEL", "HOSTED_CHAT_MODEL")):
            if args.live:
                try:
                    run(name, os.environ[variable], dispatch)
                except Exception:
                    sys.exit(f"{name} failed. Check configuration, policy, service and response shape.")
            else:
                run(name, "fixture", dispatch)
            print(name, "live" if args.live else "loopback", "three tasks and governed host save passed")
