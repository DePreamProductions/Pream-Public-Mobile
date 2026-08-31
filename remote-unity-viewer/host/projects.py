"""Discovering and launching Unity projects on the host machine.

Projects come from two places: the Unity Hub project list and any folders the
user configured as scan roots. Editors are resolved from the Hub installation
directories so a project starts with the version it was authored in.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Iterable

log = logging.getLogger(__name__)

PROJECT_MARKER = Path("ProjectSettings") / "ProjectVersion.txt"
SKIP_DIRS = {
    "Library", "Temp", "Obj", "Build", "Builds", "Logs", "obj", "bin",
    "node_modules", ".git", ".svn", ".vs", ".idea", "UserSettings",
}


@dataclass
class UnityProject:
    path: str
    name: str
    version: str | None = None
    last_modified: float | None = None
    source: str = "scan"
    editor: str | None = None
    running: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# ---------------------------------------------------------------------------
# Filesystem helpers
# ---------------------------------------------------------------------------

def read_project_version(project_dir: str | os.PathLike[str]) -> str | None:
    """Parse ``m_EditorVersion`` out of ProjectSettings/ProjectVersion.txt."""
    marker = Path(project_dir) / PROJECT_MARKER
    try:
        text = marker.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    for line in text.splitlines():
        if line.startswith("m_EditorVersion:"):
            return line.split(":", 1)[1].strip()
    return None


def is_unity_project(path: str | os.PathLike[str]) -> bool:
    p = Path(path)
    return (p / "ProjectSettings").is_dir() and (p / "Assets").is_dir()


def scan_for_projects(roots: Iterable[str], max_depth: int = 3) -> list[UnityProject]:
    """Walk ``roots`` looking for Unity projects, at most ``max_depth`` deep."""
    found: dict[str, UnityProject] = {}
    for root in roots:
        base = Path(os.path.expanduser(str(root)))
        if not base.is_dir():
            continue
        _scan_dir(base, base, max_depth, found)
    return list(found.values())


def _scan_dir(current: Path, base: Path, max_depth: int, found: dict[str, UnityProject]) -> None:
    if is_unity_project(current):
        key = str(current.resolve())
        found.setdefault(key, _project_from_dir(current))
        return  # never descend into a project
    depth = len(current.relative_to(base).parts)
    if depth >= max_depth:
        return
    try:
        entries = list(os.scandir(current))
    except OSError:
        return
    for entry in entries:
        if not entry.is_dir(follow_symlinks=False) or entry.name in SKIP_DIRS:
            continue
        if entry.name.startswith("."):
            continue
        _scan_dir(Path(entry.path), base, max_depth, found)


def _project_from_dir(path: Path) -> UnityProject:
    try:
        modified = path.stat().st_mtime
    except OSError:
        modified = None
    return UnityProject(
        path=str(path),
        name=path.name,
        version=read_project_version(path),
        last_modified=modified,
        source="scan",
    )


# ---------------------------------------------------------------------------
# Unity Hub integration
# ---------------------------------------------------------------------------

def hub_config_dir(platform: str | None = None, home: Path | None = None) -> Path:
    platform = platform or sys.platform
    home = Path(home) if home else Path.home()
    if platform.startswith("win"):
        appdata = os.environ.get("APPDATA")
        base = Path(appdata) if appdata else home / "AppData" / "Roaming"
        return base / "UnityHub"
    if platform == "darwin":
        return home / "Library" / "Application Support" / "UnityHub"
    return home / ".config" / "UnityHub"


def load_hub_projects(hub_dir: Path) -> list[UnityProject]:
    """Read the Hub's projects-v1.json (schema differs across Hub versions)."""
    path = Path(hub_dir) / "projects-v1.json"
    data = _read_json(path)
    if not isinstance(data, dict):
        return []
    entries = data.get("data") if isinstance(data.get("data"), dict) else data
    projects: list[UnityProject] = []
    for key, value in (entries or {}).items():
        if key in {"schema_version", "data"}:
            continue
        info = value if isinstance(value, dict) else {}
        project_path = str(info.get("path") or key)
        if not project_path:
            continue
        modified = info.get("lastModified")
        if isinstance(modified, (int, float)) and modified > 1e11:
            modified = modified / 1000.0  # Hub stores milliseconds
        projects.append(
            UnityProject(
                path=project_path,
                name=str(info.get("title") or Path(project_path).name),
                version=info.get("version") or read_project_version(project_path),
                last_modified=modified if isinstance(modified, (int, float)) else None,
                source="hub",
            )
        )
    return projects


def editor_roots(platform: str | None = None, home: Path | None = None,
                 extra: Iterable[str] = ()) -> list[Path]:
    platform = platform or sys.platform
    home = Path(home) if home else Path.home()
    roots: list[Path] = [Path(os.path.expanduser(str(p))) for p in extra]
    hub_dir = hub_config_dir(platform, home)
    secondary = _read_json(hub_dir / "secondaryInstallPath.json")
    if isinstance(secondary, str) and secondary.strip():
        roots.append(Path(secondary.strip()))
    if platform.startswith("win"):
        program_files = os.environ.get("PROGRAMFILES", r"C:\Program Files")
        roots.append(Path(program_files) / "Unity" / "Hub" / "Editor")
    elif platform == "darwin":
        roots.append(Path("/Applications/Unity/Hub/Editor"))
    else:
        roots.append(home / "Unity" / "Hub" / "Editor")
        roots.append(Path("/opt/unity/Hub/Editor"))
    seen: list[Path] = []
    for root in roots:
        if root not in seen:
            seen.append(root)
    return seen


def editor_executable(version_dir: Path, platform: str | None = None) -> Path | None:
    platform = platform or sys.platform
    if platform.startswith("win"):
        candidate = version_dir / "Editor" / "Unity.exe"
    elif platform == "darwin":
        candidate = version_dir / "Unity.app" / "Contents" / "MacOS" / "Unity"
    else:
        candidate = version_dir / "Editor" / "Unity"
    return candidate if candidate.exists() else None


def find_editors(platform: str | None = None, home: Path | None = None,
                 extra: Iterable[str] = ()) -> dict[str, str]:
    """Map Unity version -> editor executable."""
    platform = platform or sys.platform
    editors: dict[str, str] = {}
    for root in editor_roots(platform, home, extra):
        if not root.is_dir():
            continue
        try:
            entries = sorted(os.scandir(root), key=lambda e: e.name)
        except OSError:
            continue
        for entry in entries:
            if not entry.is_dir(follow_symlinks=False):
                continue
            exe = editor_executable(Path(entry.path), platform)
            if exe is not None:
                editors.setdefault(entry.name, str(exe))
    # Editors added manually in the Hub
    hub_dir = hub_config_dir(platform, home)
    manual = _read_json(hub_dir / "editors-v2.json")
    if isinstance(manual, dict):
        entries = manual.get("data") if isinstance(manual.get("data"), dict) else manual
        for location, info in (entries or {}).items():
            if not isinstance(info, dict):
                continue
            version = str(info.get("version") or "").strip()
            path = str(info.get("location") or location)
            if version and path and Path(path).exists():
                editors.setdefault(version, path)
    return editors


def _read_json(path: Path) -> Any:
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

@dataclass
class LaunchedProject:
    path: str
    pid: int
    started_at: float
    process: Any = field(default=None, repr=False)

    @property
    def running(self) -> bool:
        proc = self.process
        return bool(proc is not None and proc.poll() is None)


class ProjectRegistry:
    """Caches discovered projects and keeps track of what we started."""

    CACHE_TTL = 30.0

    def __init__(self, roots: Iterable[str] = (), editor_paths: Iterable[str] = (),
                 scan_depth: int = 3, launch_enabled: bool = True,
                 platform: str | None = None, home: Path | None = None) -> None:
        self.roots = list(roots)
        self.editor_paths = list(editor_paths)
        self.scan_depth = scan_depth
        self.launch_enabled = launch_enabled
        self.platform = platform or sys.platform
        self.home = Path(home) if home else Path.home()
        self._cache: list[UnityProject] | None = None
        self._cached_at = 0.0
        self._launched: dict[str, LaunchedProject] = {}

    def editors(self) -> dict[str, str]:
        return find_editors(self.platform, self.home, self.editor_paths)

    def list_projects(self, refresh: bool = False) -> list[UnityProject]:
        now = time.monotonic()
        if not refresh and self._cache is not None and now - self._cached_at < self.CACHE_TTL:
            return self._decorate(self._cache)
        merged: dict[str, UnityProject] = {}
        for project in load_hub_projects(hub_config_dir(self.platform, self.home)):
            merged[_norm(project.path)] = project
        for project in scan_for_projects(self.roots, self.scan_depth):
            merged.setdefault(_norm(project.path), project)
        projects = [p for p in merged.values() if is_unity_project(p.path)]
        projects.sort(key=lambda p: (-(p.last_modified or 0), p.name.lower()))
        self._cache = projects
        self._cached_at = now
        return self._decorate(projects)

    def _decorate(self, projects: list[UnityProject]) -> list[UnityProject]:
        editors = self.editors()
        result = []
        for project in projects:
            copy = UnityProject(**{**project.to_dict()})
            copy.editor = editors.get(project.version or "")
            launched = self._launched.get(_norm(project.path))
            copy.running = bool(launched and launched.running)
            result.append(copy)
        return result

    def find(self, path: str) -> UnityProject | None:
        key = _norm(path)
        for project in self.list_projects():
            if _norm(project.path) == key:
                return project
        return None

    def launch(self, path: str) -> dict[str, Any]:
        """Start the Unity editor for a known project. Raises ValueError on refusal."""
        if not self.launch_enabled:
            raise ValueError("Projektstart ist in der Konfiguration deaktiviert")
        project = self.find(path)
        if project is None:
            raise ValueError("Unbekanntes Projekt - nicht in der Projektliste")
        existing = self._launched.get(_norm(project.path))
        if existing and existing.running:
            return {"status": "already_running", "pid": existing.pid, "path": project.path}
        version = project.version or read_project_version(project.path)
        editors = self.editors()
        editor = editors.get(version or "")
        if editor is None:
            available = ", ".join(sorted(editors)) or "keine"
            raise ValueError(
                f"Kein Unity-Editor {version or '?'} installiert (vorhanden: {available})"
            )
        cmd = [editor, "-projectPath", str(project.path)]
        proc = subprocess.Popen(cmd, **_detached_kwargs(self.platform))
        self._launched[_norm(project.path)] = LaunchedProject(
            path=project.path, pid=proc.pid, started_at=time.time(), process=proc
        )
        log.info("Unity %s gestartet fuer %s (pid %s)", version, project.path, proc.pid)
        return {"status": "started", "pid": proc.pid, "path": project.path,
                "version": version, "editor": editor}

    def running(self) -> list[dict[str, Any]]:
        return [
            {"path": item.path, "pid": item.pid, "started_at": item.started_at}
            for item in self._launched.values()
            if item.running
        ]


def _norm(path: str) -> str:
    return os.path.normcase(os.path.normpath(str(path)))


def _detached_kwargs(platform: str) -> dict[str, Any]:
    """Keep Unity alive when the host agent stops."""
    if platform.startswith("win"):
        flags = 0
        flags |= getattr(subprocess, "DETACHED_PROCESS", 0)
        flags |= getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        return {"creationflags": flags, "close_fds": True}
    return {"start_new_session": True, "close_fds": True,
            "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
