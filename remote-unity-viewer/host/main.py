"""Command line entry point for the host agent."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from . import __version__
from .capture import create_backend
from .config import Config
from .network import collect_report, format_report, local_addresses

log = logging.getLogger("ruv")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="remote-unity-viewer",
        description="Streame den Bildschirm deines Unity-Rechners aufs Handy und steuere ihn fern.",
    )
    parser.add_argument("--host", help="Netzwerk-Interface (Standard 0.0.0.0)")
    parser.add_argument("--port", type=int, help="Port (Standard 8765)")
    parser.add_argument("--token", help="Zugangs-Token setzen (sonst automatisch erzeugt)")
    parser.add_argument("--new-token", action="store_true", help="Neues Token erzeugen und speichern")
    parser.add_argument("--config", help="Pfad zur Konfigurationsdatei")
    parser.add_argument("--no-input", action="store_true", help="Fernsteuerung deaktivieren (nur Ansicht)")
    parser.add_argument("--fps", type=int, help="Ziel-Bildrate")
    parser.add_argument("--quality", type=int, help="JPEG-Qualitaet 10-95")
    parser.add_argument("--width", type=int, help="Maximale Bildbreite in Pixeln")
    parser.add_argument("--monitor", type=int, help="Monitor-Index (0 = alle)")
    parser.add_argument("--add-root", action="append", default=[], metavar="ORDNER",
                        help="Ordner dauerhaft nach Unity-Projekten durchsuchen (mehrfach moeglich)")
    parser.add_argument("--synthetic", action="store_true", help="Testbild statt echter Bildschirmaufnahme")
    parser.add_argument("--netzcheck", action="store_true",
                        help="Prueft, ob dieser Anschluss fuer den Fernzugriff per Router-VPN taugt")
    parser.add_argument("--qr", metavar="ADRESSE",
                        help="QR-Code fuer eine beliebige Adresse ausgeben, z.B. 192.168.178.20")
    parser.add_argument("--log-level", default="info", choices=["debug", "info", "warning", "error"])
    parser.add_argument("--version", action="version", version=f"Remote Unity Viewer {__version__}")
    return parser


def prepare_platform() -> None:
    """Make the process DPI aware so capture and input use the same pixel grid."""
    if not sys.platform.startswith("win"):
        return
    try:
        import ctypes

        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)  # PER_MONITOR_AWARE
        except (AttributeError, OSError):
            ctypes.windll.user32.SetProcessDPIAware()
    except Exception:  # pragma: no cover - Windows only
        log.debug("DPI-Awareness konnte nicht gesetzt werden", exc_info=True)


def apply_args(config: Config, args: argparse.Namespace) -> Config:
    from .config import FPS_RANGE, QUALITY_RANGE, WIDTH_RANGE, clamp, generate_token

    if args.host:
        config.host = args.host
    if args.port:
        config.port = args.port
    if args.token:
        config.token = args.token
    if args.new_token:
        config.token = generate_token()
    if args.no_input:
        config.input.enabled = False
    if args.fps:
        config.capture.fps = clamp(args.fps, *FPS_RANGE, config.capture.fps)
    if args.quality:
        config.capture.quality = clamp(args.quality, *QUALITY_RANGE, config.capture.quality)
    if args.width:
        config.capture.max_width = clamp(args.width, *WIDTH_RANGE, config.capture.max_width)
    if args.monitor is not None:
        config.capture.monitor = args.monitor
        config.capture.region = None
    for root in args.add_root:
        resolved = str(Path(root).expanduser())
        if resolved not in config.projects.roots:
            config.projects.roots.append(resolved)
    return config


def print_banner(config: Config) -> None:
    port = config.port
    urls = [f"http://{address}:{port}/?t={config.token}" for address in local_addresses()]
    urls.append(f"http://127.0.0.1:{port}/?t={config.token}")
    line = "=" * 68
    print(f"\n{line}\n  Remote Unity Viewer {__version__}\n{line}")
    print(f"  Token      : {config.token}")
    print(f"  Config     : {config.path}")
    print(f"  Steuerung  : {'aktiv' if config.input.enabled else 'AUS (nur Ansicht)'}")
    print("  Adressen   :")
    for url in urls:
        print(f"    {url}")
    print(f"{line}")
    print("  Handy im gleichen WLAN: obige Adresse oeffnen oder QR scannen.")
    print("  Unterwegs per Router-VPN: erst 'run_host.py --netzcheck' ausfuehren,")
    print("  Anleitung in docs/FERNZUGRIFF.md\n")
    _print_qr(urls[0])


def _print_qr(url: str) -> None:
    try:
        import qrcode  # optional dependency
    except ImportError:
        print("  (Tipp: 'pip install qrcode' zeigt hier einen QR-Code zum Scannen)\n")
        return
    try:
        qr = qrcode.QRCode(border=1)
        qr.add_data(url)
        qr.make(fit=True)
        qr.print_ascii(invert=True)
        print()
    except Exception:  # pragma: no cover - terminal specific
        log.debug("QR-Code konnte nicht gezeichnet werden", exc_info=True)


def build_url(target: str, config: Config) -> str:
    """Macht aus '192.168.178.20', 'host:9000' oder einer vollen URL eine Adresse."""
    target = target.strip()
    if not target.startswith(("http://", "https://")):
        if ":" not in target.rsplit("/", 1)[-1]:
            target = f"{target}:{config.port}"
        target = f"http://{target}"
    if "/" not in target.split("://", 1)[1]:
        target += "/"
    separator = "&" if "?" in target else "?"
    return f"{target}{separator}t={config.token}"


def print_single_qr(target: str, config: Config) -> None:
    url = build_url(target, config)
    print(f"\n  {url}\n")
    _print_qr(url)


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    logging.basicConfig(
        level=getattr(logging, args.log_level.upper()),
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    prepare_platform()

    config = Config.load(args.config)
    apply_args(config, args)
    config.apply_env_overrides()
    config.save()

    if args.netzcheck:
        print(format_report(collect_report(port=config.port)))
        return 0

    if args.qr:
        print_single_qr(args.qr, config)
        return 0

    from .server import create_app

    backend = create_backend("synthetic" if args.synthetic else "auto")
    app = create_app(config, backend=backend)
    print_banner(config)

    import uvicorn

    uvicorn.run(app, host=config.host, port=config.port, log_level=args.log_level,
                ws_ping_interval=20, ws_ping_timeout=20)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
