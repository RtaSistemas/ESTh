"""
API of the ES-DE theme editor.

Endpoints:
  GET  /schema        -> declarative schema of the supported elements (the frontend
                          builds the property inspector from it)
  POST /theme/parse    -> takes theme.xml, returns the internal model (JSON)
  POST /theme/serialize -> takes the internal model (JSON), returns theme.xml
  /folders, /folder/... -> theme folder on the disk (theme_folder.py)

If the frontend is built (npm run build), it also serves the page.
"""

import logging
import mimetypes
import sys
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .capabilities import CapabilitiesParseError, parse_capabilities
from .change_element import ChangeError, move_element, rename_element
from .compose import ComposeError
from .new_variable import create_variable, use_variable
from .parser import ThemeParseError, parse_theme_xml
from .schema.es_de_elements import ELEMENTS, REFERENCE_RESOLUTION, PropType
from .serializer import ThemeSerializeError, serialize_theme
from .theme_assets import list_assets
from .theme_folder import (
    FileChangedError,
    FolderError,
    add_images,
    create_theme,
    find_animation,
    find_font,
    find_image,
    list_folders,
    open_theme,
    preview_theme,
    save_theme,
)
from .theme_images import check_images
from .theme_structure import create_file, create_option
from .transitions import change_transitions
from .variables import VariablesParseError, parse_variables_xml

DEV_SERVER = "http://localhost:5173"

app = FastAPI(title="ES-DE Theme Editor API", version="0.2.2")


# Registered before CORS, to be inside it: the default error handling
# responds without the headers, and the browser hides the response from the page.
@app.middleware("http")
async def guard_request(request: Request, call_next):
    # CORS only prevents a site from READING the response; the request would still
    # run, and this program writes files. So a request from another site is refused.
    origin = request.headers.get("origin")
    if origin and origin not in (DEV_SERVER, f"http://{request.headers.get('host')}"):
        return JSONResponse({"detail": "Request from another site refused."}, status_code=403)
    try:
        return await call_next(request)
    except Exception:
        logging.getLogger("uvicorn.error").exception("error in %s", request.url.path)
        return JSONResponse(
            {"detail": "Internal error in the backend. The cause is in the backend terminal."}, status_code=500
        )


# CORS is open to the dev server of the frontend (Vite, default port 5173).
# Restrict it before any deployment beyond local use.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[DEV_SERVER],
    allow_methods=["*"],
    allow_headers=["*"],
)
# A site can point its own name to 127.0.0.1; the Host header gives it away.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.get("/schema")
def get_schema():
    return {
        "referenceResolution": REFERENCE_RESOLUTION,
        "elements": {
            tag: {
                "group": el.group,
                "views": el.views,
                "instancesPerView": el.instances_per_view,
                "defaultZIndex": el.default_z_index,
                "newValues": dict(el.new_values),
                "common": el.common,
                "properties": [
                    {
                        "name": p.name,
                        "type": p.type.value,
                        "default": p.default,
                        "minValue": p.min_value,
                        "maxValue": p.max_value,
                        "validValues": p.valid_values,
                        "suggestions": p.suggestions,
                        "maxSuggestions": p.max_suggestions,
                        "onlyWhen": p.only_when,
                        "needs": p.needs,
                        "asset": p.asset if p.type == PropType.PATH else None,
                        "help": p.help,
                        "unit": p.unit,
                        "inPreview": p.in_preview,
                    }
                    for p in el.properties
                ],
            }
            for tag, el in ELEMENTS.items()
        },
    }


@app.post("/theme/parse")
async def parse_theme(file: UploadFile):
    xml_bytes = await file.read()
    try:
        return parse_theme_xml(xml_bytes)
    except ThemeParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/theme/serialize")
def serialize(model: dict):
    try:
        xml_bytes = serialize_theme(model)
    except ThemeSerializeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return Response(content=xml_bytes, media_type="application/xml")


@app.post("/capabilities/parse")
async def read_capabilities(file: UploadFile):
    xml_bytes = await file.read()
    try:
        return {"colorSchemes": parse_capabilities(xml_bytes)["colorSchemes"]}
    except CapabilitiesParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/variables/parse")
async def parse_variables(file: UploadFile, scheme_name: str = ""):
    xml_bytes = await file.read()
    try:
        variables = parse_variables_xml(xml_bytes, scheme_name=scheme_name or None)
    except VariablesParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"schemeName": scheme_name, "variables": variables}


class OpenRequest(BaseModel):
    path: str


class NewThemeRequest(BaseModel):
    parent: str
    name: str
    layout: Literal["list", "carousel", "grid"]


class PreviewRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}


class SaveRequest(BaseModel):
    model: dict
    revisions: dict[str, str] = {}      # path in the theme -> version
    force: bool = False


class RenameRequest(BaseModel):
    model: dict
    view: str
    type: str
    name: str
    newName: str


class MoveRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}
    view: str
    type: str
    name: str
    file: str
    container: int
    copyIt: bool = False
    toView: Literal["", "system", "gamelist"] = ""


@app.post("/element/rename")
def rename(request: RenameRequest):
    try:
        return rename_element(request.model, request.view, request.type, request.name, request.newName)
    except (ChangeError, FolderError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/element/move")
def move(request: MoveRequest):
    try:
        return move_element(request.model, request.options, request.view, request.type, request.name,
                            (request.file, request.container), request.copyIt, request.toView)
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class VariableRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}
    name: str
    link: dict | None = None


class NewVariableRequest(VariableRequest):
    value: str
    scope: Literal["theme", "colorScheme", "fontSize"] = "theme"


@app.post("/variable/create")
def create(request: NewVariableRequest):
    try:
        return create_variable(request.model, request.options, request.name, request.value, request.scope,
                               request.link)
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/variable/use")
def use(request: VariableRequest):
    try:
        return use_variable(request.model, request.options, request.name, request.link or {})
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class NewOptionRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}
    kind: Literal["variant", "colorScheme", "fontSize", "aspectRatio"]
    name: str
    label: str = ""
    source: str = ""


class NewFileRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}
    path: str
    file: str
    container: int


class TransitionProfile(BaseModel):
    name: str = ""
    label: str = ""
    selectable: bool = True
    values: dict[str, str]


class TransitionsRequest(BaseModel):
    model: dict
    options: dict[str, str] = {}
    profiles: list[TransitionProfile]
    removed: list[str] = []
    hidden: list[str] = []


@app.post("/theme/option")
def new_option(request: NewOptionRequest):
    try:
        return create_option(request.model, request.options, request.kind, request.name, request.label, request.source)
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/theme/file")
def new_file(request: NewFileRequest):
    try:
        return create_file(request.model, request.options, request.path, request.file, request.container)
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/theme/transitions")
def set_transitions(request: TransitionsRequest):
    profiles = [profile.model_dump() for profile in request.profiles]
    try:
        return change_transitions(request.model, request.options, profiles, request.removed, request.hidden)
    except (ChangeError, FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/folders")
def get_folders(path: str | None = None):
    try:
        return list_folders(path)
    except FolderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/folder/open")
def open_folder(request: OpenRequest):
    try:
        return open_theme(request.path)
    except (FolderError, ThemeParseError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/folder/new")
def new_theme(request: NewThemeRequest):
    try:
        return create_theme(request.parent, request.name, request.layout)
    except FolderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/folder/preview")
def preview_folder(request: PreviewRequest):
    try:
        return preview_theme(request.model, request.options)
    except (FolderError, ComposeError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/folder/save")
def save_folder(request: SaveRequest):
    try:
        return save_theme(request.model, request.revisions, request.force)
    except FileChangedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (FolderError, ThemeSerializeError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/folder/assets")
def get_assets(folder: str, kind: Literal["image", "font", "video", "animation"]):
    try:
        return list_assets(folder, kind)
    except FolderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/folder/images")
def get_images(folder: str):
    try:
        return check_images(folder)
    except FolderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/folder/images")
def new_images(files: list[UploadFile], systems: list[str] = Form(), folder: str = Form(), pattern: str = Form(),
               replace: list[str] = Form(default=[])):
    if len(files) != len(systems) or len(set(systems)) != len(systems):
        raise HTTPException(status_code=422, detail="each image must have its own system")
    try:
        images = {system: file.file.read() for system, file in zip(systems, files)}
        return add_images(folder, pattern, images, set(replace))
    except FolderError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/folder/image")
def get_image(folder: str, path: str):
    try:
        return _theme_file(find_image(folder, path))
    except FolderError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/folder/font")
def get_font(folder: str, path: str):
    try:
        return _theme_file(find_font(folder, path))
    except FolderError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/folder/animation")
def get_animation(folder: str, path: str):
    try:
        return _theme_file(find_animation(folder, path))
    except FolderError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


def _theme_file(file: Path) -> FileResponse:
    return FileResponse(file, headers={
        "Cache-Control": "no-cache",            # the file can change on the disk
        "X-Content-Type-Options": "nosniff",
        # An SVG from a third party can contain a script; opened directly, it does not run.
        "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    })


# Last: the page takes "/", and the routes above have precedence.
_bundle = getattr(sys, "_MEIPASS", None)        # internal folder of the executable
mimetypes.add_type("image/webp", ".webp")       # some computers do not know it
PAGE = Path(_bundle) / "frontend" if _bundle else Path(__file__).parents[2] / "frontend" / "dist"
if PAGE.is_dir():
    app.mount("/", StaticFiles(directory=PAGE, html=True), name="page")
