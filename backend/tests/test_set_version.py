"""The tag of a release gives its version to the program."""

import shutil
from pathlib import Path

import pytest

from set_version import FILES, set_version

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def copy(tmp_path):
    for name in FILES:
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / name, tmp_path / name)
    return tmp_path


@pytest.mark.parametrize("tag, version", [("v9.8.7", "9.8.7"), ("v10.0.0-beta.2", "10.0.0-beta.2")])
def test_the_version_of_the_tag_goes_to_all_the_files(copy, tag, version):
    before = {name: (copy / name).read_text(encoding="utf-8") for name in FILES}
    set_version(tag, copy)
    for name, old in before.items():
        lines = [(a, b) for a, b in zip(old.splitlines(), (copy / name).read_text(encoding="utf-8").splitlines(), strict=True) if a != b]
        assert len(lines) == (2 if name.endswith("lock.json") else 1), name
        assert all(f'"{version}"' in new for _, new in lines), name


@pytest.mark.parametrize("tag", ["0.2.2", "v0.2", "v1.2.3\n", 'v1.2.3"; x', "vnext", ""])
def test_a_tag_that_is_not_a_version_is_refused(copy, tag):
    before = {name: (copy / name).read_bytes() for name in FILES}
    with pytest.raises(SystemExit):
        set_version(tag, copy)
    assert before == {name: (copy / name).read_bytes() for name in FILES}
