"""Testes de API (main.py) via TestClient — cobre o contrato dos endpoints
que o frontend consome (GET /schema, POST /theme/parse|serialize, etc)."""

import io

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app, base_url="http://localhost:8000")


def test_get_schema_returns_reference_resolution_and_elements():
    res = client.get("/schema")

    assert res.status_code == 200
    body = res.json()
    assert body["referenceResolution"] == [1920, 1080]
    assert len(body["elements"]) == 13
    assert "carousel" in body["elements"]


def test_theme_parse_roundtrip_through_api():
    xml = b'<theme><view name="gamelist"><image name="frame1"><pos>0.1 0.1</pos></image></view></theme>'

    parse_res = client.post(
        "/theme/parse", files={"file": ("theme.xml", io.BytesIO(xml), "application/xml")}
    )
    assert parse_res.status_code == 200
    model = parse_res.json()
    assert model["views"]["gamelist"][0]["properties"]["pos"] == [0.1, 0.1]

    serialize_res = client.post("/theme/serialize", json=model)
    assert serialize_res.status_code == 200
    assert serialize_res.content == xml


def test_theme_serialize_invalid_value_returns_422_with_the_cause():
    model = {"views": {"system": [
        {"type": "carousel", "name": "main", "properties": {"itemScale": 99}}
    ]}}

    res = client.post("/theme/serialize", json=model)

    assert res.status_code == 422
    assert "itemScale" in res.json()["detail"]
    assert "0.2 a 3" in res.json()["detail"]


def test_every_new_element_from_the_schema_can_be_exported():
    # O frontend cria o elemento com os defaults de GET /schema.
    for tag, element in client.get("/schema").json()["elements"].items():
        properties = {p["name"]: p["default"] for p in element["properties"]}
        model = {"views": {element["views"][0]: [{"type": tag, "name": "new", "properties": properties}]}}
        res = client.post("/theme/serialize", json=model)
        assert res.status_code == 200, (tag, res.text)


def test_theme_parse_malformed_xml_returns_422():
    res = client.post(
        "/theme/parse", files={"file": ("theme.xml", io.BytesIO(b"<theme><view>"), "application/xml")}
    )
    assert res.status_code == 422


def test_capabilities_parse():
    xml = b'<ripple><colorScheme name="dark"><displayName>Dark</displayName></colorScheme></ripple>'

    res = client.post(
        "/capabilities/parse", files={"file": ("capabilities.xml", io.BytesIO(xml), "application/xml")}
    )

    assert res.status_code == 200
    assert res.json() == {"colorSchemes": [{"name": "dark", "displayName": "Dark"}]}


def test_variables_parse():
    xml = b"<theme><variables><gameNameColor>000000FF</gameNameColor></variables></theme>"

    res = client.post(
        "/variables/parse?scheme_name=dark",
        files={"file": ("variables.xml", io.BytesIO(xml), "application/xml")},
    )

    assert res.status_code == 200
    assert res.json() == {"schemeName": "dark", "variables": {"gameNameColor": "000000FF"}}


def test_an_internal_error_can_be_read_by_the_page(monkeypatch):
    # Sem o cabeçalho de CORS, o navegador esconde a resposta e o editor diria
    # que o backend não está rodando.
    def broken(_model):
        raise RuntimeError("defeito")

    monkeypatch.setattr("app.main.serialize_theme", broken)
    origin = "http://localhost:5173"
    res = TestClient(app, base_url="http://localhost:8000", raise_server_exceptions=False).post(
        "/theme/serialize", json={}, headers={"Origin": origin}
    )

    assert res.status_code == 500
    assert res.headers["access-control-allow-origin"] == origin


def test_a_request_from_another_site_is_refused():
    for origin in ("https://example.com", "null", "http://localhost:9999"):
        assert client.post("/theme/serialize", json={}, headers={"Origin": origin}).status_code == 403


def test_a_request_from_the_page_of_the_program_is_accepted():
    assert client.get("/schema", headers={"Origin": "http://localhost:8000"}).status_code == 200


def test_another_host_name_is_refused():
    assert client.get("/schema", headers={"Host": "example.com"}).status_code == 400
