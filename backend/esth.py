"""
ESTh in one program: the backend also serves the built page.

    python esth.py [--port 8000] [--no-browser]

This is also the entry point of the executable (PyInstaller).
"""

import argparse
import socket
import sys
import webbrowser

import uvicorn

from app.main import app

FIRST_PORT = 8000
PORTS = 20


class Server(uvicorn.Server):
    """Opens the browser only after the server responds."""

    open_browser = True

    async def startup(self, sockets=None) -> None:
        await super().startup(sockets=sockets)
        if self.started:
            url = f"http://localhost:{self.config.port}"
            print(f"ESTh: {url}  (Ctrl+C to stop)", flush=True)
            if self.open_browser:
                webbrowser.open(url)


def free_port(first: int) -> int:
    """The first port that no other program uses, for example a second ESTh."""
    for port in range(first, first + PORTS):
        with socket.socket() as probe:
            if sys.platform != "win32":     # there, this option lets two programs share a port
                probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    sys.exit(f"Other programs use the ports {first} to {first + PORTS - 1}. Select a port with --port.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Visual editor for ES-DE themes")
    parser.add_argument("--port", type=int, help=f"default: the first free port from {FIRST_PORT}")
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()

    port = free_port(FIRST_PORT) if options.port is None else options.port
    # Only this computer: the program reads and writes the user's files.
    server = Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    server.open_browser = not options.no_browser
    server.run()


if __name__ == "__main__":
    main()
