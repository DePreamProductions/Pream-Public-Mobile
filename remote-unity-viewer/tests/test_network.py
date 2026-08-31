from host.network import (
    NetworkReport,
    assess,
    classify_ipv4,
    discover_router,
    find_wan_control_url,
    format_report,
    is_global_ipv6,
    local_addresses,
    parse_external_ip,
    parse_ssdp_location,
    preferred_ipv4,
    suggested_router_address,
)

DESCRIPTION_XML = """<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <deviceType>urn:schemas-upnp-org:device:InternetGatewayDevice:1</deviceType>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:Layer3Forwarding:1</serviceType>
        <controlURL>/upnp/control/l3f</controlURL>
      </service>
      <service>
        <serviceType>urn:schemas-upnp-org:service:WANIPConnection:1</serviceType>
        <controlURL>/igdupnp/control/WANIPConn1</controlURL>
      </service>
    </serviceList>
  </device>
</root>"""


def test_classify_ipv4():
    assert classify_ipv4("84.130.1.5") == "public"
    assert classify_ipv4("100.70.3.4") == "cgnat"        # DS-Lite / CGNAT
    assert classify_ipv4("100.63.255.255") == "public"   # knapp ausserhalb
    assert classify_ipv4("100.128.0.1") == "public"      # ebenso
    assert classify_ipv4("192.168.178.1") == "private"
    assert classify_ipv4("kaputt") == "invalid"
    assert classify_ipv4(None) == "unknown"


def test_is_global_ipv6():
    assert is_global_ipv6("2003:cd:1234::1") is True
    assert is_global_ipv6("fe80::1") is False
    assert is_global_ipv6("::1") is False
    assert is_global_ipv6("192.168.1.1") is False


def test_parse_ssdp_location():
    response = (b"HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=1800\r\n"
                b"LOCATION: http://192.168.178.1:49000/desc.xml\r\n\r\n")
    assert parse_ssdp_location(response) == "http://192.168.178.1:49000/desc.xml"
    assert parse_ssdp_location(b"HTTP/1.1 200 OK\r\n\r\n") is None


def test_find_wan_control_url_resolves_relative_path():
    found = find_wan_control_url(DESCRIPTION_XML, "http://192.168.178.1:49000/desc.xml")
    assert found == ("http://192.168.178.1:49000/igdupnp/control/WANIPConn1",
                     "urn:schemas-upnp-org:service:WANIPConnection:1")


def test_find_wan_control_url_without_wan_service():
    xml = '<?xml version="1.0"?><root><device><serviceList></serviceList></device></root>'
    assert find_wan_control_url(xml, "http://x/desc.xml") is None
    assert find_wan_control_url("kein xml", "http://x/desc.xml") is None


def test_parse_external_ip():
    assert parse_external_ip("<a><NewExternalIPAddress>84.1.2.3</NewExternalIPAddress></a>") == "84.1.2.3"
    assert parse_external_ip("<a><NewExternalIPAddress></NewExternalIPAddress></a>") is None
    assert parse_external_ip("<a/>") is None


def test_suggested_router_address():
    assert suggested_router_address("192.168.178.20") == "192.168.178.1"
    assert suggested_router_address(None) is None
    assert suggested_router_address("keine-ip") is None


def test_assess_public_address_is_a_go():
    report = NetworkReport(lan_ipv4="192.168.178.20", external_ipv4="84.130.1.5")
    entries = assess(report)
    assert entries[0][0] == "OK"
    assert "funktioniert" in " ".join(text for _, text in entries)


def test_assess_dslite_is_a_warning():
    report = NetworkReport(lan_ipv4="192.168.178.20", external_ipv4="100.70.3.4")
    mark, text = assess(report)[0]
    assert mark == "!"
    assert "DS-Lite" in text


def test_assess_dslite_with_ipv6_offers_a_way_out():
    report = NetworkReport(lan_ipv4="192.168.178.20", external_ipv4="100.70.3.4",
                           global_ipv6="2003:cd::1")
    texts = [text for _, text in assess(report)]
    assert any("IPv6" in text and "WireGuard" in text for text in texts)
    assert not any("Tailscale" in text for text in texts)


def test_assess_without_anything_says_so():
    report = NetworkReport(lan_ipv4="192.168.178.20", external_ipv4="100.70.3.4")
    assert any("Tailscale" in text for _, text in assess(report))


def test_assess_router_behind_router():
    report = NetworkReport(external_ipv4="192.168.2.5")
    assert "Kaskade" in assess(report)[0][1]


def test_assess_reminds_about_a_fixed_address():
    report = NetworkReport(lan_ipv4="192.168.178.20", external_ipv4="84.130.1.5")
    assert any("feste Adresse" in text for _, text in assess(report))


def test_format_report_mentions_the_phone_address():
    report = NetworkReport(lan_ipv4="192.168.178.20", all_ipv4=["192.168.178.20"],
                           external_ipv4="84.130.1.5", router_ip="192.168.178.1", port=8765)
    text = format_report(report)
    assert "http://192.168.178.20:8765" in text
    assert "192.168.178.1" in text
    assert "FERNZUGRIFF.md" in text


def test_format_report_marks_a_guessed_router():
    report = NetworkReport(lan_ipv4="192.168.178.20", router_ip="192.168.178.1",
                           router_guessed=True)
    assert "(geraten)" in format_report(report)


def test_discovery_fails_quietly_without_a_router():
    assert discover_router(timeout=0.4) is None


def test_local_helpers_do_not_raise():
    assert isinstance(local_addresses(), list)
    address = preferred_ipv4()
    assert address is None or classify_ipv4(address) in {"private", "public", "cgnat"}
