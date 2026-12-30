"""
ESTh em um só programa: o backend entrega também a página já construída.

    python esth.py [--port 8000] [--no-browser]

É também a entrada do executável (PyInstaller).
"""

import argparse
import webbrowser

import uvicorn

from app.main import app


class Server(uvicorn.Server):
    """Abre o navegador só depois que o servidor responde."""

    open_browser = True

    async def startup(self, sockets=None) -> None:
        await super().startup(sockets=sockets)
        if self.started:
            url = f"http://localhost:{self.config.port}"
            print(f"ESTh: {url}  (Ctrl+C para sair)", flush=True)
            if self.open_browser:
                webbrowser.open(url)


def main() -> None:
    parser = argparse.ArgumentParser(description="Editor visual de temas do ES-DE")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()

    # Só este computador: o programa lê e grava arquivos do usuário.
    server = Server(uvicorn.Config(app, host="127.0.0.1", port=options.port, log_level="warning"))
    server.open_browser = not options.no_browser
    server.run()


if __name__ == "__main__":
    main()
