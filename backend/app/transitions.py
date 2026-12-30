"""
The `<transitions>` profiles of capabilities.xml: how ES-DE goes from one screen
to another.

As in theme_structure.py, nothing is written here: the result is another model.
Only the pieces that changed are replaced: labels in other languages and comments
stay as they are.
"""

import re
from xml.sax.saxutils import escape, quoteattr

from .capabilities import (
    ANIMATIONS,
    BUILTIN_PROFILES,
    TRANSITIONS,
    CapabilitiesParseError,
    label_node,
    parse_capabilities,
    transition_nodes,
    with_root,
)
from .change_element import ChangeError
from .compose import CAPABILITIES_FILE, refusals
from .serializer import open_patcher
from .theme_folder import read_text, to_compose
from .theme_structure import patched_text, with_texts
from .xml_input import encode_source, parse_root

_HIDDEN = "suppressTransitionProfiles"


def change_transitions(model: dict, options: dict[str, str], profiles: list[dict], removed: list[str],
                       hidden: list[str]) -> dict:
    """
    Makes the theme have *profiles*, in this order, and hides the built-in ones in *hidden*.

    A profile with an empty name is a new one. The others must have the order of the
    file, but any of them can become the first: it is the one that ES-DE uses.
    """
    _check(profiles, hidden)
    known = (model.get("files") or {}).get(CAPABILITIES_FILE)
    text = with_root(known["source"] if known else read_text(model, CAPABILITIES_FILE))
    try:
        before = parse_capabilities(encode_source(text))
        profiles = _named(profiles, text)
        for name in removed:
            text = _edit(text, name, lambda patcher, ref, _: patcher.remove(ref))
        current = {profile["name"]: profile for profile in before["transitions"]}
        for profile in profiles:
            if old := current.get(profile["name"]):
                text = _change(text, old, profile)
            else:
                text = _add(text, profile)
        if profiles:
            text = _make_first(text, profiles[0]["name"])
        text = _hide(text, before["hiddenTransitions"], hidden)
        after = parse_capabilities(encode_source(text))
    except CapabilitiesParseError as exc:
        raise ChangeError(f"{CAPABILITIES_FILE} was not read: {exc}") from exc
    if after["transitions"] != profiles or set(after["hiddenTransitions"]) != set(hidden):
        raise ChangeError(f"{CAPABILITIES_FILE} is not the same as on the screen. Close this window and open it again")

    result = with_texts(model, {CAPABILITIES_FILE: text})
    if removed:
        known_causes = refusals(*to_compose(model, options))
        new = [cause for cause in refusals(*to_compose(result["model"], options)) if cause not in known_causes]
        if new:
            raise ChangeError(f"the theme uses a profile that you removed, and ES-DE would reject it. Cause: {new[0]}")
    return result


def _check(profiles: list[dict], hidden: list[str]) -> None:
    for profile in profiles:
        values = profile["values"]
        if set(values) != set(TRANSITIONS) or not set(values.values()) <= {"", *ANIMATIONS} or not any(values.values()):
            raise ChangeError(f"each profile must have at least one change of screen, with {', '.join(ANIMATIONS)}")
        # ES-DE stops when it opens its menu with a single profile that has no label.
        if profile["selectable"] and not profile["label"].strip():
            raise ChangeError("write a label: ES-DE shows it in its menu")
    if not set(hidden) <= set(BUILTIN_PROFILES):
        raise ChangeError(f"ES-DE has only {', '.join(BUILTIN_PROFILES)}")


def _named(profiles: list[dict], text: str) -> list[dict]:
    """Gives a name, made from the label, to each new profile."""
    used = {node.get("name") for node in parse_root(encode_source(text)).findall("transitions")} | set(BUILTIN_PROFILES)
    result = []
    for profile in profiles:
        name = profile["name"]
        if not name:
            start = "-".join(re.findall(r"[a-z0-9]+", profile["label"].lower())) or "transitions"
            name, count = start, 1
            while name in used:
                count += 1
                name = f"{start}-{count}"
            used.add(name)
        result.append({**profile, "name": name})
    return result


def _edit(text: str, name: str, change) -> str:
    """Calls *change* with the patcher, the position of the profile *name* and the positions of all nodes."""
    root = parse_root(encode_source(text))
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    node = next((each for each in transition_nodes(root) if each.get("name") == name), None)
    if node is None:
        raise ChangeError(f'{CAPABILITIES_FILE} does not have the profile "{name}"')
    _, patcher = open_patcher(text)
    change(patcher, refs[node], (node, refs))
    return patched_text(text, patcher)


def _change(text: str, old: dict, new: dict) -> str:
    changes = {change: value for change, value in new["values"].items() if value != old["values"][change]}
    if new["selectable"] != old["selectable"]:
        changes["selectable"] = str(new["selectable"]).lower()
    if new["label"] != old["label"]:
        changes["label"] = new["label"]
    if not changes:
        return text

    def apply(patcher, ref, found):
        node, refs = found
        added = {}
        for tag, value in changes.items():
            # ES-DE reads the first one of each.
            child = label_node(node) if tag == "label" else node.find(tag)
            if child is None:
                added[tag] = value
            elif value:
                patcher.set_text(refs[child], value)
            else:
                for repeated in [child] if tag == "label" else node.findall(tag):
                    patcher.remove(refs[repeated])
        if added:
            patcher.set(ref, added)
    return _edit(text, old["name"], apply)


def _add(text: str, profile: dict) -> str:
    _, patcher = open_patcher(text)
    parts = {"label": profile["label"], "selectable": str(profile["selectable"]).lower(), **profile["values"]}
    lines = [f"\t<{tag}>{escape(value)}</{tag}>" for tag, value in parts.items() if value]
    patcher.append(0, [f"<transitions name={quoteattr(profile['name'])}>", *lines, "</transitions>"], ("transitions",))
    return patched_text(text, patcher)


def _make_first(text: str, name: str) -> str:
    first = transition_nodes(parse_root(encode_source(text)))[0].get("name")
    if name == first:
        return text
    return _edit(text, name, lambda patcher, ref, found: patcher.move_before(
        ref, next(found[1][node] for node in found[1] if node.tag == "transitions" and node.get("name") == first)))


def _hide(text: str, before: list[str], hidden: list[str]) -> str:
    root = parse_root(encode_source(text))
    refs = {node: ref for ref, node in enumerate(root.iter("*"))}
    _, patcher = open_patcher(text)
    blocks = root.findall(_HIDDEN)
    added = [f"<entry>{name}</entry>" for name in BUILTIN_PROFILES if name in hidden and name not in before]
    for block in blocks:
        entries = block.findall("entry")
        shown = [entry for entry in entries if entry.text in before and entry.text not in hidden]
        if entries and len(shown) == len(entries) and not (added and block is blocks[-1]):
            patcher.remove(refs[block])
        else:
            for entry in shown:
                patcher.remove(refs[entry])
    if added and blocks:
        patcher.append(refs[blocks[-1]], added, ())
    elif added:
        patcher.append(0, [f"<{_HIDDEN}>", *(f"\t{entry}" for entry in added), f"</{_HIDDEN}>"], ("transitions",))
    return patched_text(text, patcher)
