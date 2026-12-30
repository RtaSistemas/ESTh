"""The start of the program: a person who opens it with a double click cannot select a port."""

import socket

import pytest

import esth


def _listen(port=0):
    taken = socket.socket()
    taken.bind(("127.0.0.1", port))
    taken.listen()
    return taken


def test_a_free_port_is_used():
    with _listen() as taken:
        port = taken.getsockname()[1]
    assert esth.free_port(port) == port


def test_a_busy_port_gives_the_next_free_one():
    with _listen() as taken:
        port = taken.getsockname()[1]
        assert port < esth.free_port(port) < port + esth.PORTS


def test_without_a_free_port_the_message_says_what_to_do(monkeypatch):
    monkeypatch.setattr(esth, "PORTS", 1)
    with _listen() as taken, pytest.raises(SystemExit, match="--port"):
        esth.free_port(taken.getsockname()[1])
