"""
ESTh in one program: the backend also serves the built page.

    python esth.py [--port 8000] [--no-browser]

This is also the entry point of the executable (PyInstaller).
"""

import argparse
import webbrowser

import uvicorn

from app.main import app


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


def main() -> None:
    parser = argparse.ArgumentParser(description="Visual editor for ES-DE themes")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()

    # Only this computer: the program reads and writes the user's files.
    server = Server(uvicorn.Config(app, host="127.0.0.1", port=options.port, log_level="warning"))
    server.open_browser = not options.no_browser
    server.run()


if __name__ == "__main__":
    main()
