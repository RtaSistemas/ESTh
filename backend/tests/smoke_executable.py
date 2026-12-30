"""
Tests the packaged ESTh: the page opens, and a theme is opened and saved.

    python tests/smoke_executable.py dist/esth

Only the standard library: it runs against the executable, without the backend code.
"""

import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

PORT = 8765
URL = f"http://localhost:{PORT}"
THEME = b'<theme><!-- c --><view name="system"><image name="a"><pos>0 0</pos></image></view></theme>'


def call(path: str, body: dict | None = None) -> bytes:
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(URL + path, data, {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=10) as response:
        return response.read()


def wait_until_ready(process: subprocess.Popen) -> None:
    for _ in range(60):
        if process.poll() is not None:
            sys.exit(f"the program stopped with the code {process.returncode}")
        try:
            call("/schema")
            return
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    sys.exit("the program did not respond in 30 seconds")


def main(executable: str) -> None:
    process = subprocess.Popen([executable, "--no-browser", "--port", str(PORT)])
    try:
        wait_until_ready(process)
        assert b'<div id="root">' in call("/"), "the page is not in the executable"
        assert len(json.loads(call("/schema"))["elements"]) == 13

        with tempfile.TemporaryDirectory() as folder:
            theme = Path(folder, "theme.xml")
            theme.write_bytes(THEME)
            opened = json.loads(call("/folder/open", {"path": folder}))
            opened["model"]["views"]["system"][0]["properties"]["pos"] = [0.5, 0.5]
            call("/folder/save", {"model": opened["model"], "revisions": {"theme.xml": opened["revision"]}})
            assert theme.read_bytes() == THEME.replace(b"0 0", b"0.50000 0.50000")
            [backup] = Path(folder, ".esth-backup").iterdir()
            assert backup.read_bytes() == THEME
        print("executable: ok")
    finally:
        process.terminate()
        process.wait(10)


if __name__ == "__main__":
    main(sys.argv[1])
