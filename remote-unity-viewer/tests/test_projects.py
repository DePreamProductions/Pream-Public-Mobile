import json

import pytest

from host.projects import (
    ProjectRegistry,
    find_editors,
    hub_config_dir,
    is_unity_project,
    load_hub_projects,
    read_project_version,
    scan_for_projects,
)


def make_project(root, name, version="2022.3.10f1"):
    project = root / name
    (project / "ProjectSettings").mkdir(parents=True)
    (project / "Assets").mkdir()
    (project / "ProjectSettings" / "ProjectVersion.txt").write_text(
        f"m_EditorVersion: {version}\nm_EditorVersionWithRevision: {version} (abc123)\n"
    )
    return project


def make_editor(home, version, platform="linux"):
    if platform == "darwin":
        exe = home / "Unity" / version / "Unity.app" / "Contents" / "MacOS" / "Unity"
    else:
        exe = home / "Unity" / "Hub" / "Editor" / version / "Editor" / "Unity"
    exe.parent.mkdir(parents=True, exist_ok=True)
    exe.write_text("#!/bin/sh\nexit 0\n")
    exe.chmod(0o755)
    return exe


@pytest.fixture
def workspace(tmp_path):
    home = tmp_path / "home"
    projects = tmp_path / "projects"
    (home / ".config" / "UnityHub").mkdir(parents=True)
    projects.mkdir()
    return {"home": home, "projects": projects, "tmp": tmp_path}


def test_read_project_version(workspace):
    project = make_project(workspace["projects"], "Game", "6000.0.23f1")
    assert read_project_version(project) == "6000.0.23f1"


def test_read_project_version_missing(tmp_path):
    assert read_project_version(tmp_path) is None


def test_is_unity_project(tmp_path):
    project = make_project(tmp_path, "Game")
    assert is_unity_project(project) is True
    assert is_unity_project(tmp_path) is False


def test_scan_finds_nested_projects(workspace):
    make_project(workspace["projects"], "Alpha")
    nested = workspace["projects"] / "sub" / "deeper"
    nested.mkdir(parents=True)
    make_project(nested, "Beta")

    found = {p.name for p in scan_for_projects([str(workspace["projects"])], max_depth=4)}
    assert found == {"Alpha", "Beta"}


def test_scan_respects_depth_limit(workspace):
    deep = workspace["projects"] / "a" / "b" / "c" / "d"
    deep.mkdir(parents=True)
    make_project(deep, "TooDeep")
    assert scan_for_projects([str(workspace["projects"])], max_depth=2) == []


def test_scan_skips_library_folders(workspace):
    project = make_project(workspace["projects"], "Alpha")
    make_project(project / "Library", "Nested")   # must never be reported
    found = [p.name for p in scan_for_projects([str(workspace["projects"])], max_depth=5)]
    assert found == ["Alpha"]


def test_scan_ignores_missing_roots():
    assert scan_for_projects(["/definitely/not/here"]) == []


def test_load_hub_projects(workspace):
    project = make_project(workspace["projects"], "HubGame")
    hub = hub_config_dir("linux", workspace["home"])
    (hub / "projects-v1.json").write_text(json.dumps({
        "schema_version": "v1",
        "data": {
            str(project): {
                "title": "HubGame",
                "path": str(project),
                "version": "2022.3.10f1",
                "lastModified": 1690000000000,
            }
        },
    }))
    projects = load_hub_projects(hub)
    assert len(projects) == 1
    assert projects[0].name == "HubGame"
    assert projects[0].source == "hub"
    assert projects[0].last_modified == pytest.approx(1690000000.0)


def test_load_hub_projects_flat_schema(workspace):
    project = make_project(workspace["projects"], "Flat")
    hub = hub_config_dir("linux", workspace["home"])
    (hub / "projects-v1.json").write_text(json.dumps({str(project): {"path": str(project)}}))
    assert [p.name for p in load_hub_projects(hub)] == ["Flat"]


def test_load_hub_projects_handles_broken_file(workspace):
    hub = hub_config_dir("linux", workspace["home"])
    (hub / "projects-v1.json").write_text("{not json")
    assert load_hub_projects(hub) == []


def test_hub_config_dir_per_platform(tmp_path):
    assert hub_config_dir("darwin", tmp_path).parts[-3:] == ("Library", "Application Support", "UnityHub")
    assert hub_config_dir("linux", tmp_path).parts[-2:] == (".config", "UnityHub")


def test_hub_config_dir_windows(tmp_path, monkeypatch):
    monkeypatch.setenv("APPDATA", str(tmp_path / "AppData" / "Roaming"))
    assert hub_config_dir("win32", tmp_path).name == "UnityHub"


def test_find_editors(workspace):
    make_editor(workspace["home"], "2022.3.10f1")
    make_editor(workspace["home"], "6000.0.23f1")
    editors = find_editors("linux", workspace["home"])
    assert set(editors) == {"2022.3.10f1", "6000.0.23f1"}


def test_find_editors_reads_manual_hub_entries(workspace):
    exe = workspace["tmp"] / "custom" / "Unity"
    exe.parent.mkdir(parents=True)
    exe.write_text("")
    hub = hub_config_dir("linux", workspace["home"])
    (hub / "editors-v2.json").write_text(json.dumps({
        "data": {str(exe): {"version": "2021.3.1f1", "location": str(exe)}}
    }))
    assert find_editors("linux", workspace["home"])["2021.3.1f1"] == str(exe)


def test_registry_merges_and_marks_editors(workspace):
    project = make_project(workspace["projects"], "Alpha")
    make_project(workspace["projects"], "Beta", version="2019.1.0f1")
    make_editor(workspace["home"], "2022.3.10f1")
    hub = hub_config_dir("linux", workspace["home"])
    (hub / "projects-v1.json").write_text(json.dumps({
        "data": {str(project): {"title": "Alpha (Hub)", "path": str(project),
                                "version": "2022.3.10f1", "lastModified": 1700000000000}}
    }))

    registry = ProjectRegistry(roots=[str(workspace["projects"])], scan_depth=3,
                               platform="linux", home=workspace["home"])
    projects = {p.name: p for p in registry.list_projects()}
    assert set(projects) == {"Alpha (Hub)", "Beta"}
    assert projects["Alpha (Hub)"].editor is not None       # 2022.3 installed
    assert projects["Beta"].editor is None                  # 2019.1 is not
    assert projects["Alpha (Hub)"].source == "hub"


def test_registry_launch_refuses_unknown_path(workspace):
    registry = ProjectRegistry(roots=[str(workspace["projects"])], platform="linux",
                               home=workspace["home"])
    with pytest.raises(ValueError, match="Unbekanntes Projekt"):
        registry.launch("/etc")


def test_registry_launch_refuses_without_editor(workspace):
    project = make_project(workspace["projects"], "NoEditor", version="2018.4.0f1")
    registry = ProjectRegistry(roots=[str(workspace["projects"])], platform="linux",
                               home=workspace["home"])
    with pytest.raises(ValueError, match="Kein Unity-Editor"):
        registry.launch(str(project))


def test_registry_launch_when_disabled(workspace):
    project = make_project(workspace["projects"], "Alpha")
    registry = ProjectRegistry(roots=[str(workspace["projects"])], launch_enabled=False,
                               platform="linux", home=workspace["home"])
    with pytest.raises(ValueError, match="deaktiviert"):
        registry.launch(str(project))


def test_registry_launch_starts_editor(workspace):
    project = make_project(workspace["projects"], "Alpha")
    make_editor(workspace["home"], "2022.3.10f1")
    registry = ProjectRegistry(roots=[str(workspace["projects"])], platform="linux",
                               home=workspace["home"])
    result = registry.launch(str(project))
    assert result["status"] == "started"
    assert result["pid"] > 0
    assert result["version"] == "2022.3.10f1"


def test_registry_caches_until_refresh(workspace):
    make_project(workspace["projects"], "Alpha")
    registry = ProjectRegistry(roots=[str(workspace["projects"])], platform="linux",
                               home=workspace["home"])
    assert len(registry.list_projects()) == 1

    make_project(workspace["projects"], "Beta")
    assert len(registry.list_projects()) == 1              # served from cache
    assert len(registry.list_projects(refresh=True)) == 2
