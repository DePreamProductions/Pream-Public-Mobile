"""Netzwerk-Diagnose fuer den Fernzugriff per Router-VPN.

Beantwortet die eine Frage, an der der Fernzugriff meistens scheitert: Ist
dieser Anschluss von aussen ueberhaupt erreichbar? Alle Abfragen laufen im
eigenen Netz -- die oeffentliche Adresse wird per UPnP beim eigenen Router
erfragt, nicht bei einem Dienst im Internet.
"""

from __future__ import annotations

import ipaddress
import logging
import re
import socket
import time
import urllib.request
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlparse
from xml.etree import ElementTree

log = logging.getLogger(__name__)

SSDP_ADDRESS = ("239.255.255.250", 1900)
SSDP_TIMEOUT = 3.0
HTTP_TIMEOUT = 4.0

#: Providers hand these out instead of a real public address (DS-Lite, CGNAT).
CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")

WAN_SERVICE_TYPES = (
    "urn:schemas-upnp-org:service:WANIPConnection:1",
    "urn:schemas-upnp-org:service:WANIPConnection:2",
    "urn:schemas-upnp-org:service:WANPPPConnection:1",
)

SOAP_BODY = (
    '<?xml version="1.0"?>'
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
    's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">'
    "<s:Body><u:GetExternalIPAddress xmlns:u=\"{service}\"/></s:Body>"
    "</s:Envelope>"
)


# ---------------------------------------------------------------------------
# Adress-Einordnung
# ---------------------------------------------------------------------------

def classify_ipv4(address: str | None) -> str:
    """'public', 'cgnat', 'private', 'invalid' oder 'unknown' (None)."""
    if not address:
        return "unknown"
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return "invalid"
    if not isinstance(ip, ipaddress.IPv4Address):
        return "invalid"
    if ip in CGNAT_NETWORK:
        return "cgnat"
    if ip.is_private or ip.is_loopback or ip.is_link_local:
        return "private"
    return "public"


def is_global_ipv6(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    return isinstance(ip, ipaddress.IPv6Address) and ip.is_global


# ---------------------------------------------------------------------------
# Lokale Adressen
# ---------------------------------------------------------------------------

def preferred_ipv4() -> str | None:
    """Die Adresse, ueber die dieser Rechner ins Netz geht (ohne Datenverkehr)."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        return sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()


def preferred_ipv6() -> str | None:
    try:
        sock = socket.socket(socket.AF_INET6, socket.SOCK_DGRAM)
    except OSError:
        return None
    try:
        sock.connect(("2001:4860:4860::8888", 1))
        address = sock.getsockname()[0].split("%")[0]
        return address if is_global_ipv6(address) else None
    except OSError:
        return None
    finally:
        sock.close()


def local_addresses() -> list[str]:
    """Alle IPv4-Adressen, unter denen dieser Rechner erreichbar sein koennte."""
    addresses: list[str] = []
    primary = preferred_ipv4()
    if primary:
        addresses.append(primary)
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            address = info[4][0]
            if address not in addresses and not address.startswith("127."):
                addresses.append(address)
    except OSError:
        pass
    return addresses


def suggested_router_address(lan_ip: str | None) -> str | None:
    """Uebliche Router-Adresse im selben Netz (x.x.x.1) als Notnagel."""
    if not lan_ip:
        return None
    try:
        ip = ipaddress.ip_address(lan_ip)
    except ValueError:
        return None
    parts = str(ip).split(".")
    if len(parts) != 4:
        return None
    return ".".join(parts[:3] + ["1"])


# ---------------------------------------------------------------------------
# UPnP: Router finden und oeffentliche Adresse erfragen
# ---------------------------------------------------------------------------

def parse_ssdp_location(response: bytes | str) -> str | None:
    text = response.decode("utf-8", "replace") if isinstance(response, bytes) else response
    for line in text.splitlines():
        if line.lower().startswith("location:"):
            return line.split(":", 1)[1].strip()
    return None


def discover_router(timeout: float = SSDP_TIMEOUT, source_ip: str | None = None) -> str | None:
    """Sucht per SSDP das Internet-Gateway und liefert dessen Beschreibungs-URL."""
    message = "\r\n".join([
        "M-SEARCH * HTTP/1.1",
        f"HOST: {SSDP_ADDRESS[0]}:{SSDP_ADDRESS[1]}",
        'MAN: "ssdp:discover"',
        "MX: 2",
        "ST: urn:schemas-upnp-org:device:InternetGatewayDevice:1",
        "",
        "",
    ]).encode("ascii")

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.settimeout(timeout)
        if source_ip:
            try:
                sock.bind((source_ip, 0))
            except OSError:
                pass
        sock.sendto(message, SSDP_ADDRESS)
        deadline = time.monotonic() + timeout
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return None
            sock.settimeout(remaining)
            try:
                data, _ = sock.recvfrom(65535)
            except (socket.timeout, OSError):
                return None            # nichts mehr zu holen
            location = parse_ssdp_location(data)
            if location:
                return location        # andere Geraete antworten evtl. auch
    finally:
        sock.close()


def _opener():
    """Direkte Verbindung ins eigene Netz, ohne einen konfigurierten Proxy."""
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def find_wan_control_url(description_xml: str, base_url: str) -> tuple[str, str] | None:
    """Sucht in der Geraetebeschreibung den WAN-Dienst. Liefert (URL, Diensttyp)."""
    try:
        root = ElementTree.fromstring(description_xml)
    except ElementTree.ParseError:
        return None
    for service in root.iter():
        if not service.tag.endswith("service"):
            continue
        service_type = _child_text(service, "serviceType")
        control_url = _child_text(service, "controlURL")
        if service_type in WAN_SERVICE_TYPES and control_url:
            return urljoin(base_url, control_url), service_type
    return None


def _child_text(element, name: str) -> str | None:
    for child in element:
        if child.tag.endswith(name) and child.text:
            return child.text.strip()
    return None


def parse_external_ip(soap_response: str) -> str | None:
    match = re.search(r"<NewExternalIPAddress>\s*([^<\s]*)\s*</NewExternalIPAddress>", soap_response)
    if not match:
        return None
    value = match.group(1).strip()
    return value or None


def external_ipv4_via_upnp(location: str, timeout: float = HTTP_TIMEOUT) -> str | None:
    """Fragt den eigenen Router nach seiner oeffentlichen IPv4-Adresse."""
    opener = _opener()
    try:
        with opener.open(location, timeout=timeout) as response:
            description = response.read().decode("utf-8", "replace")
    except Exception as exc:
        log.debug("Geraetebeschreibung nicht lesbar: %s", exc)
        return None

    found = find_wan_control_url(description, location)
    if not found:
        return None
    control_url, service_type = found

    request = urllib.request.Request(
        control_url,
        data=SOAP_BODY.format(service=service_type).encode("utf-8"),
        headers={
            "Content-Type": 'text/xml; charset="utf-8"',
            "SOAPAction": f'"{service_type}#GetExternalIPAddress"',
        },
        method="POST",
    )
    try:
        with opener.open(request, timeout=timeout) as response:
            return parse_external_ip(response.read().decode("utf-8", "replace"))
    except Exception as exc:
        log.debug("UPnP-Abfrage fehlgeschlagen: %s", exc)
        return None


# ---------------------------------------------------------------------------
# Bericht
# ---------------------------------------------------------------------------

@dataclass
class NetworkReport:
    lan_ipv4: str | None = None
    all_ipv4: list[str] = field(default_factory=list)
    global_ipv6: str | None = None
    router_ip: str | None = None
    router_guessed: bool = False
    external_ipv4: str | None = None
    upnp_reachable: bool = False
    port: int = 8765

    @property
    def external_kind(self) -> str:
        return classify_ipv4(self.external_ipv4)


def collect_report(port: int = 8765, discovery_timeout: float = SSDP_TIMEOUT) -> NetworkReport:
    report = NetworkReport(port=port)
    report.lan_ipv4 = preferred_ipv4()
    report.all_ipv4 = local_addresses()
    report.global_ipv6 = preferred_ipv6()

    location = discover_router(discovery_timeout, report.lan_ipv4)
    if location:
        report.upnp_reachable = True
        host = urlparse(location).hostname
        report.router_ip = host
        report.external_ipv4 = external_ipv4_via_upnp(location)
    if not report.router_ip:
        report.router_ip = suggested_router_address(report.lan_ipv4)
        report.router_guessed = report.router_ip is not None
    return report


def assess(report: NetworkReport) -> list[tuple[str, str]]:
    """Bewertung als Liste aus (Markierung, Text)."""
    lines: list[tuple[str, str]] = []
    kind = report.external_kind

    if kind == "public":
        lines.append(("OK", "Du hast eine eigene oeffentliche IPv4-Adresse. "
                            "Der Router-VPN-Weg funktioniert bei dir."))
    elif kind == "cgnat":
        lines.append(("!", "Dein Anbieter gibt dir keine eigene oeffentliche IPv4 "
                           "(DS-Lite / CGNAT). Ueber IPv4 ist der Anschluss von "
                           "aussen nicht erreichbar."))
    elif kind == "private":
        lines.append(("!", "Der Router meldet eine private Adresse nach aussen. "
                           "Vermutlich haengt er hinter einem zweiten Router "
                           "(Kaskade) - dann muss das VPN auf dem aeusseren Geraet laufen."))
    else:
        lines.append(("?", "Die oeffentliche Adresse liess sich nicht ermitteln. "
                           "Im Router UPnP einschalten (FritzBox: Heimnetz -> "
                           "Netzwerk -> Netzwerkeinstellungen -> "
                           "'Statusinformationen ueber UPnP uebertragen') "
                           "und erneut pruefen."))

    if report.global_ipv6:
        lines.append(("OK", "Globale IPv6-Adresse vorhanden - WireGuard kann auch "
                            "ueber IPv6 laufen, wenn dein Mobilfunkanbieter IPv6 kann "
                            "(bei Telekom, Vodafone und O2 inzwischen ueblich)."))
    elif kind != "public":
        lines.append(("!", "Auch kein globales IPv6. Ohne oeffentliche Adresse "
                           "bleibt nur ein Vermittlungsdienst wie Tailscale."))

    if report.lan_ipv4:
        lines.append(("i", f"Vergib diesem Rechner im Router eine feste Adresse "
                           f"({report.lan_ipv4}), sonst zeigt der QR-Code "
                           f"irgendwann ins Leere."))
    return lines


def format_report(report: NetworkReport) -> str:
    width = 68
    out = ["", "=" * width, "  Verbindungs-Check", "=" * width]
    out.append("  Dieser Rechner")
    out.append(f"    LAN-Adresse       : {report.lan_ipv4 or 'nicht gefunden'}")
    extra = [a for a in report.all_ipv4 if a != report.lan_ipv4]
    if extra:
        out.append(f"    weitere Adressen  : {', '.join(extra)}")
    out.append(f"    IPv6 (global)     : {report.global_ipv6 or 'keine'}")
    out.append("  Router")
    suffix = "  (geraten)" if report.router_guessed else ""
    out.append(f"    Adresse           : {report.router_ip or 'nicht gefunden'}{suffix}")
    out.append(f"    oeffentliche IPv4 : {report.external_ipv4 or 'unbekannt'}")
    out.append("  Bewertung")
    for mark, text in assess(report):
        for index, chunk in enumerate(_wrap(text, width - 12)):
            prefix = f"    [{mark}] " if index == 0 else "         "
            out.append(prefix + chunk)
    if report.lan_ipv4:
        out.append("  Adresse fuers Handy (im WLAN und spaeter im VPN gleich)")
        out.append(f"    http://{report.lan_ipv4}:{report.port}")
    out.append("=" * width)
    out.append("  Einrichtung Schritt fuer Schritt: docs/FERNZUGRIFF.md")
    out.append("")
    return "\n".join(out)


def _wrap(text: str, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if len(candidate) > width and current:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines or [""]
