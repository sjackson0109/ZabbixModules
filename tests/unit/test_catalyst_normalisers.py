"""Cisco Catalyst producers and the shared options they use, on small invented walks (no device's data): port-channels
as propVirtual(53) and PAgP groups, VLANs from CISCO-VTP-MIB, Catalyst stack-member numbering, CPU and memory from
CISCO-PROCESS-MIB and CISCO-MEMORY-POOL-MIB, PoE ports joined through ENTITY-MIB, an LLDP local port without a
subtype, and dot1qPortVlanTable indexed by ifIndex (HPE Comware)."""
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

import jsonschema
import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "templates"))
import _common  # noqa: E402
RUNNER = ROOT / "tests/js/run_normaliser.cjs"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node.js is required")
UPTIME = "1.3.6.1.2.1.1.3.0|67|60480000"
# Runs a producer that no template has yet, composed exactly as the generator composes it.
CUSTOM = ("const R = require(process.argv[1]); const fs = require('fs'); const entry = JSON.parse(process.argv[2]);"
          "process.stdout.write(new Function('value', R.compose(entry))(R.walkText(fs.readFileSync(process.argv[3],"
          " 'utf8'), entry.walk)));")


def walk(tmp_path: Path, *records: str, name: str = "walk") -> Path:
    path = tmp_path / f"{name}.snmprec"
    path.write_text("\n".join((UPTIME,) + records) + "\n", encoding="utf-8")
    return path


def run(raw_key: str, path: Path) -> dict:
    return json.loads(subprocess.run(["node", str(RUNNER), raw_key, str(path)], check=True, capture_output=True,
                                     text=True).stdout)


def run_entry(entry: dict, path: Path) -> dict:
    return json.loads(subprocess.run(["node", "-e", CUSTOM, str(RUNNER), json.dumps(entry), str(path)], check=True,
                                     capture_output=True, text=True).stdout)


def uid(name: str) -> str:
    return "if-" + hashlib.sha256(f"name:{name}".encode()).hexdigest()[:24]


def interfaces(*rows: tuple[int, str, int]) -> list[str]:
    """ifDescr, ifName, ifType and ifOperStatus (up) for (ifIndex, name, ifType) rows."""
    out = []
    for index, name, kind in rows:
        out += [f"1.3.6.1.2.1.2.2.1.2.{index}|4|{name}", f"1.3.6.1.2.1.31.1.1.1.1.{index}|4|{name}",
                f"1.3.6.1.2.1.2.2.1.3.{index}|2|{kind}", f"1.3.6.1.2.1.2.2.1.8.{index}|2|1"]
    return out


def bitmap(vlans: list[int], first: int = 0) -> str:
    """A 128-octet VLAN bitmap, most significant bit first, its first bit standing for VLAN `first`."""
    octets = bytearray(128)
    for vlan in vlans:
        bit = vlan - first
        octets[bit // 8] |= 0x80 >> (bit % 8)
    return octets.hex()


@pytest.fixture(scope="module")
def validator():
    schema = json.loads((ROOT / "schemas/envelope-1.2.schema.json").read_text(encoding="utf-8"))
    return jsonschema.Draft202012Validator(schema)


# --- LAG -----------------------------------------------------------------------------------------------------------

def test_catalyst_port_channels_are_found_through_ifstack_and_pagp(tmp_path):
    path = walk(tmp_path, *interfaces(
        (10101, "Gi1/0/1", 6), (10102, "Gi1/0/2", 6), (10103, "Gi1/0/3", 6), (10104, "Gi1/0/4", 6),
        (10105, "Gi1/0/5", 6), (11101, "Gi3/0/1", 6), (5001, "Po1", 53), (5002, "Po2", 53), (5003, "Po3", 53),
        (6001, "StackPort1", 53), (6002, "StackSub-St1-1", 53), (7001, "Vl1", 53)),
        # Po1: a cross-stack bundle seen in ifStackTable; Po3 too. StackPort over StackSub is no bundle.
        "1.3.6.1.2.1.31.1.2.1.3.5001.10101|2|1", "1.3.6.1.2.1.31.1.2.1.3.5001.11101|2|1",
        "1.3.6.1.2.1.31.1.2.1.3.5003.10104|2|1", "1.3.6.1.2.1.31.1.2.1.3.6001.6002|2|1",
        # pagpEthcOperationMode (1) and pagpGroupIfIndex (8): Po1 members disagree, Po2 is PAgP, Po3 is "on",
        # and Gi1/0/5 is aggregated to itself (an individual port).
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.10101|2|3", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.10101|2|5001",
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.11101|2|2", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.11101|2|5001",
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.10102|2|3", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.10102|2|5002",
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.10103|2|3", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.10103|2|5002",
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.10104|2|2", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.10104|2|5003",
        "1.3.6.1.4.1.9.9.98.1.1.1.1.1.10105|2|3", "1.3.6.1.4.1.9.9.98.1.1.1.1.8.10105|2|10105")
    envelope = run("ne.raw.lag.cisco", path)
    assert (envelope["status"], envelope["errors"]) == ("ok", [])
    assert [(r["name"], r["mode"], r["member_interface_uids"]) for r in envelope["data"]] == [
        ("Po1", "unknown", [uid("Gi1/0/1"), uid("Gi3/0/1")]),
        ("Po2", "pagp", [uid("Gi1/0/2"), uid("Gi1/0/3")]),
        ("Po3", "static", [uid("Gi1/0/4")])]
    # The standard producer counts ieee8023adLag(161) only, as before.
    assert run("ne.raw.lag", path)["data"] == []


# --- VLAN ----------------------------------------------------------------------------------------------------------

VTP_VLANS = ("1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.1|2|1", "1.3.6.1.4.1.9.9.46.1.3.1.1.3.1.1|2|1",
             "1.3.6.1.4.1.9.9.46.1.3.1.1.4.1.1|4|default",
             "1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.10|2|1", "1.3.6.1.4.1.9.9.46.1.3.1.1.3.1.10|2|1",
             "1.3.6.1.4.1.9.9.46.1.3.1.1.4.1.10|4|VLAN0010",
             "1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.20|2|2", "1.3.6.1.4.1.9.9.46.1.3.1.1.3.1.20|2|1",
             "1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.1500|2|1", "1.3.6.1.4.1.9.9.46.1.3.1.1.3.1.1500|2|1",
             # The reserved FDDI VLAN has another vtpVlanType and is not listed.
             "1.3.6.1.4.1.9.9.46.1.3.1.1.2.1.1002|2|1", "1.3.6.1.4.1.9.9.46.1.3.1.1.3.1.1002|2|2")


def test_catalyst_vlans_come_from_vtp_and_vlan_membership(tmp_path):
    trunk = "1.3.6.1.4.1.9.9.46.1.6.1.1"
    path = walk(tmp_path, *interfaces((10101, "Gi1/0/1", 6), (10102, "Gi1/0/2", 6), (10103, "Gi1/0/3", 6),
                                      (10104, "Gi1/0/4", 6)), *VTP_VLANS,
                # Gi1/0/1 trunks, allowing 1, 10, 30 (which does not exist) and 1500 (in the 2k bitmap).
                f"{trunk}.4.10101|4x|{bitmap([1, 10, 30])}", f"{trunk}.17.10101|4x|{bitmap([1500], 1024)}",
                f"{trunk}.5.10101|2|1", f"{trunk}.14.10101|2|1", f"{trunk}.16.10101|2|4",
                f"{trunk}.5.10102|2|1", f"{trunk}.14.10102|2|2", f"{trunk}.16.10102|2|6",
                f"{trunk}.5.10103|2|1", f"{trunk}.14.10103|2|2", f"{trunk}.16.10103|2|6",
                "1.3.6.1.4.1.9.9.68.1.2.2.1.2.10102|2|10", "1.3.6.1.4.1.9.9.68.1.2.2.1.2.10104|2|20")
    envelope = run("ne.raw.vlan.cisco", path)
    assert (envelope["status"], envelope["warnings"]) == ("ok", [])
    vlans = [(r["vlan_id"], r["state"], r["name"]) for r in envelope["data"] if r["kind"] == "vlan"]
    assert vlans == [(1, "permanent", "default"), (10, "permanent", "VLAN0010"), (20, "other", None),
                     (1500, "permanent", None)]
    ports = {r["interface_uid"]: r for r in envelope["data"] if r["kind"] == "port"}
    assert {k: (r["mode"], r["pvid"], r["tagged"], r["untagged"]) for k, r in ports.items()} == {
        uid("Gi1/0/1"): ("trunk", 1, "10,1500", "1"),
        uid("Gi1/0/2"): ("access", 10, "", "10"),
        uid("Gi1/0/3"): ("unknown", None, None, None),
        uid("Gi1/0/4"): ("access", 20, "", "20")}
    assert {(r["bridge_port"], r["source"]) for r in ports.values()} == {(None, "cisco-vtp")}


def test_without_trunking_status_the_encapsulation_decides(tmp_path):
    trunk = "1.3.6.1.4.1.9.9.46.1.6.1.1"
    path = walk(tmp_path, *interfaces((10101, "Gi1/0/1", 6), (10102, "Gi1/0/2", 6)), *VTP_VLANS,
                f"{trunk}.5.10101|2|1", f"{trunk}.16.10101|2|4", f"{trunk}.5.10102|2|1", f"{trunk}.16.10102|2|5",
                "1.3.6.1.4.1.9.9.68.1.2.2.1.2.10102|2|10")
    ports = [r for r in run("ne.raw.vlan.cisco", path)["data"] if r["kind"] == "port"]
    # No allowed-VLAN bitmap was walked, so the trunk's tagged VLANs are unknown; a port still negotiating is neither.
    assert [(r["mode"], r["pvid"], r["tagged"], r["untagged"]) for r in ports] == [
        ("trunk", 1, None, "1"), ("unknown", None, None, None)]


def test_a_walk_without_vtp_tables_is_unsupported(tmp_path):
    assert run("ne.raw.vlan.cisco", walk(tmp_path, *interfaces((1, "Gi1/0/1", 6))))["status"] == "unsupported"


def test_pvids_indexed_by_ifindex_move_to_their_bridge_ports(tmp_path):
    # Bridge port 1 is ifIndex 164 and bridge port 2 is ifIndex 165; the agent keys dot1qPvid by ifIndex.
    qb = "1.3.6.1.2.1.17.7.1.4"
    path = walk(tmp_path, *interfaces((164, "GE1/0/1", 6), (165, "GE1/0/2", 6)),
                "1.3.6.1.2.1.17.1.4.1.2.1|2|164", "1.3.6.1.2.1.17.1.4.1.2.2|2|165",
                f"{qb}.3.1.2.1|4x|c0", f"{qb}.3.1.4.1|4x|80", f"{qb}.3.1.2.10|4x|40", f"{qb}.3.1.4.10|4x|40",
                f"{qb}.5.1.1.164|66|1", f"{qb}.5.1.1.165|66|10")
    entry = {**next(e for e in json.loads((ROOT / "templates/source/datasets.json").read_text(encoding="utf-8"))
                    ["datasets"] if e["adapter"] == "standard-q-bridge")}
    standard = {r["bridge_port"]: r["pvid"] for r in run_entry(entry, path)["data"] if r["kind"] == "port"}
    assert standard == {1: None, 2: None, 164: 1, 165: 10}   # the PVID keys read as bridge ports
    entry["call"] = "normaliseVlan(w, e, {pvidIndex: 'ifindex'})"
    moved = run_entry(entry, path)
    assert moved["status"] == "ok"
    assert {r["bridge_port"]: (r["pvid"], r["untagged"]) for r in moved["data"] if r["kind"] == "port"} == {
        1: (1, "1"), 2: (10, "10")}


# --- interfaces ----------------------------------------------------------------------------------------------------

def stack_entities(chassis: dict[int, int]) -> list[str]:
    """A stack entity (1), the given chassis rows {index: entPhysicalParentRelPos}, and under each a module and one
    port mapped to ifIndex 10000 + chassis index."""
    ent = "1.3.6.1.2.1.47.1.1.1.1"
    out = [f"{ent}.5.1|2|11"]
    for index, relpos in chassis.items():
        module, port = index + 1, index + 10
        out += [f"{ent}.5.{index}|2|3", f"{ent}.4.{index}|2|1", f"{ent}.6.{index}|2|{relpos}",
                f"{ent}.5.{module}|2|9", f"{ent}.4.{module}|2|{index}", f"{ent}.6.{module}|2|0",
                f"{ent}.5.{port}|2|10", f"{ent}.4.{port}|2|{module}", f"{ent}.6.{port}|2|1",
                f"1.3.6.1.2.1.47.1.3.2.1.2.{port}.0|6|1.3.6.1.2.1.2.2.1.1.{10000 + index}"]
        out += [f"1.3.6.1.2.1.2.2.1.2.{10000 + index}|4|port-{index}", f"1.3.6.1.2.1.31.1.1.1.1.{10000 + index}|4|port-{index}",
                f"1.3.6.1.2.1.2.2.1.3.{10000 + index}|2|6", f"1.3.6.1.2.1.2.2.1.7.{10000 + index}|2|1",
                f"1.3.6.1.2.1.2.2.1.8.{10000 + index}|2|1"]
    return out


def members(envelope: dict) -> dict[str, int]:
    return {r["name"]: r["member"] for r in envelope["data"]}


def test_catalyst_stack_members_follow_the_chassis_index(tmp_path):
    # A classic IOS stack: chassis 1001, 2001 and 3001, whose entPhysicalParentRelPos reads 0, 2 and 3.
    path = walk(tmp_path, *stack_entities({1001: 0, 2001: 2, 3001: 3}))
    assert members(run("ne.raw.if.inventory", path)) == {"port-1001": 0, "port-2001": 2, "port-3001": 3}
    assert members(run("ne.raw.if.inventory.cisco", path)) == {"port-1001": 1, "port-2001": 2, "port-3001": 3}
    # IOS XE numbers member N's chassis N x 1000; cswSwitchNumCurrent, where reported, wins.
    path = walk(tmp_path, *stack_entities({1000: 0, 2000: 1}), "1.3.6.1.4.1.9.9.500.1.2.1.1.1.2000|66|5", name="xe")
    assert members(run("ne.raw.if.inventory.cisco", path)) == {"port-1000": 1, "port-2000": 5}
    # A StackWise Virtual pair (chassis 2 and 500) is outside that numbering and keeps its relative positions.
    path = walk(tmp_path, *stack_entities({2: 1, 500: 2}), name="svl")
    assert members(run("ne.raw.if.inventory.cisco", path)) == {"port-2": 1, "port-500": 2}


# --- hardware ------------------------------------------------------------------------------------------------------

ENVMON_PARTS = ("1.3.6.1.4.1.9.9.13.1.3.1.2.1008|4|Switch 1 - Inlet Temp Sensor", "1.3.6.1.4.1.9.9.13.1.3.1.6.1008|2|1",
                "1.3.6.1.4.1.9.9.13.1.3.1.7.1008|2|31", "1.3.6.1.4.1.9.9.13.1.3.1.4.1008|2|56",
                "1.3.6.1.4.1.9.9.13.1.4.1.2.1007|4|Switch 1 - FAN 1", "1.3.6.1.4.1.9.9.13.1.4.1.3.1007|2|1",
                "1.3.6.1.4.1.9.9.13.1.5.1.2.1006|4|Switch 1 - Power Supply A", "1.3.6.1.4.1.9.9.13.1.5.1.3.1006|2|1",
                "1.3.6.1.4.1.9.9.13.1.5.1.4.1006|2|2", "1.3.6.1.4.1.9.9.13.1.5.1.3.2006|2|5")
CPM = "1.3.6.1.4.1.9.9.109.1.1.1.1"


def by_kind(envelope: dict) -> dict:
    return {r["kind"]: r for r in envelope["data"] if r["kind"] in ("cpu", "memory")}


def test_classic_ios_reports_its_one_cpu_and_the_processor_pool(tmp_path, validator):
    path = walk(tmp_path, *ENVMON_PARTS, f"{CPM}.2.1|2|0", f"{CPM}.6.1|66|10", f"{CPM}.7.1|66|20", f"{CPM}.8.1|66|30",
                "1.3.6.1.4.1.9.9.48.1.1.1.2.1|4|Processor", "1.3.6.1.4.1.9.9.48.1.1.1.4.1|2|1",
                "1.3.6.1.4.1.9.9.48.1.1.1.5.1|66|1000000", "1.3.6.1.4.1.9.9.48.1.1.1.6.1|66|3000000",
                "1.3.6.1.4.1.9.9.48.1.1.1.5.2|66|5", "1.3.6.1.4.1.9.9.48.1.1.1.6.2|66|5")
    envelope = run("ne.raw.hw.catalyst", path)
    validator.validate(envelope)
    assert (envelope["status"], envelope["warnings"]) == ("ok", [])
    rows = by_kind(envelope)
    assert [rows["cpu"][k] for k in ("util_5s_pct", "util_1m_pct", "util_5m_pct")] == [10, 20, 30]
    assert (rows["memory"]["total_bytes"], rows["memory"]["free_bytes"], rows["memory"]["util_pct"]) == (4000000, 3000000, 25)
    parts = {r["uid"]: (r["state"], r.get("celsius"), r.get("shutdown_c")) for r in envelope["data"]
             if r["kind"] in ("psu", "fan", "temperature")}
    assert parts == {"psu-1006": ("ok", None, None), "psu-2006": ("not_present", None, None),
                     "fan-1007": ("ok", None, None), "temperature-1008": ("ok", 31, 56)}


def test_ios_xe_reports_the_active_members_cpu_and_its_memory(tmp_path, validator):
    path = walk(tmp_path, f"{CPM}.2.19|2|1000", f"{CPM}.7.19|66|80", f"{CPM}.8.19|66|90",
                f"{CPM}.2.20|2|2000", f"{CPM}.7.20|66|4", f"{CPM}.8.20|66|5",
                f"{CPM}.17.20|70|1000", f"{CPM}.19.20|70|3000",
                "1.3.6.1.4.1.9.9.500.1.2.1.1.3.1000|2|2", "1.3.6.1.4.1.9.9.500.1.2.1.1.3.2000|2|1")
    envelope = run("ne.raw.hw.catalyst", path)
    validator.validate(envelope)
    rows = by_kind(envelope)
    assert (rows["cpu"]["util_1m_pct"], rows["cpu"]["util_5m_pct"]) == (4, 5)
    assert (rows["memory"]["total_bytes"], rows["memory"]["util_pct"]) == (4000 * 1024, 25)
    assert envelope["warnings"] == []


def test_a_cpu_that_maps_to_no_active_chassis_is_reported_with_a_warning(tmp_path):
    # StackWise Virtual: each row names a supervisor CPU entity, not the chassis cswSwitchRole is indexed by.
    path = walk(tmp_path, f"{CPM}.2.28|2|3051", f"{CPM}.7.28|66|2", f"{CPM}.8.28|66|3",
                f"{CPM}.2.30|2|13051", f"{CPM}.7.30|66|7", f"{CPM}.8.30|66|8",
                "1.3.6.1.4.1.9.9.500.1.2.1.1.3.2|2|1", "1.3.6.1.4.1.9.9.500.1.2.1.1.3.500|2|4")
    envelope = run("ne.raw.hw.catalyst", path)
    assert envelope["status"] == "ok"
    assert [w["code"] for w in envelope["warnings"]] == ["cpu_member_unresolved", "memory_unreadable"]
    assert by_kind(envelope)["cpu"]["util_5m_pct"] == 3


def test_catalyst_hardware_without_any_of_its_mibs_is_unsupported(tmp_path):
    assert run("ne.raw.hw.catalyst", walk(tmp_path))["status"] == "unsupported"


# --- PoE -----------------------------------------------------------------------------------------------------------

def test_catalyst_poe_ports_join_their_interfaces_through_entity_mib(tmp_path, validator):
    port, cpe = "1.3.6.1.2.1.105.1.1.1", "1.3.6.1.4.1.9.9.402.1.2.1"
    path = walk(tmp_path, *interfaces((10101, "Gi1/0/1", 6), (11147, "Gi3/0/47", 6)),
                f"{port}.3.1.1|2|1", f"{port}.6.1.1|2|3", f"{port}.3.1.2|2|1", f"{port}.6.1.2|2|2",
                f"{port}.3.3.47|2|1", f"{port}.6.3.47|2|3",
                "1.3.6.1.2.1.105.1.3.1.1.2.1|66|370", "1.3.6.1.2.1.105.1.3.1.1.3.1|2|1",
                "1.3.6.1.2.1.105.1.3.1.1.4.1|66|40", "1.3.6.1.2.1.105.1.3.1.1.5.1|2|0",
                # Port 1/1 is entity 1010 and port 3/47 entity 3056; port 1/2 has no entity.
                f"{cpe}.11.1.1|2|1010", f"{cpe}.11.1.2|2|0", f"{cpe}.11.3.47|2|3056",
                "1.3.6.1.2.1.47.1.3.2.1.2.1010.0|6|1.3.6.1.2.1.2.2.1.1.10101",
                "1.3.6.1.2.1.47.1.3.2.1.2.3056.0|6|1.3.6.1.2.1.2.2.1.1.11147",
                f"{cpe}.9.1.1|66|15400", f"{cpe}.6.1.1|66|30000")
    envelope = run("ne.raw.poe.cisco", path)
    validator.validate(envelope)
    assert envelope["status"] == "ok" and [w["code"] for w in envelope["warnings"]] == ["port_unmapped"]
    ports = {r["uid"]: (r["name"], r["if_index"], r["interface_uid"]) for r in envelope["data"] if r["kind"] == "port"}
    assert ports == {"port-1-1": ("Gi1/0/1", 10101, uid("Gi1/0/1")), "port-1-2": ("Port 1/2", None, None),
                     "port-3-47": ("Gi3/0/47", 11147, uid("Gi3/0/47"))}
    (pse,) = [r for r in envelope["data"] if r["kind"] == "pse"]
    # A usage threshold of 0 is outside RFC 3621's 1-99: no device threshold.
    assert (pse["name"], pse["power_w"], pse["usage_threshold_pct"]) == ("Group 1", 370, None)
    power = run("ne.raw.poe.power.cisco", path)
    validator.validate(power)
    assert {r["uid"]: (r["power_mw"], r["power_limit_mw"]) for r in power["data"] if r["kind"] == "port"}["port-1-1"] \
        == (15400, 30000)


# --- LLDP ----------------------------------------------------------------------------------------------------------

def test_an_lldp_local_port_without_a_subtype_maps_by_its_unique_ifname(tmp_path):
    rem = "1.0.8802.1.1.2.1.4.1.1"
    path = walk(tmp_path, *interfaces((8, "Gi1/0/1", 6), (9, "Gi1/0/2", 6)),
                "1.0.8802.1.1.2.1.3.7.1.3.1|4|Gi1/0/1",
                f"{rem}.4.0.1.1|2|4", f"{rem}.5.0.1.1|4x|020000000001", f"{rem}.6.0.1.1|2|5", f"{rem}.7.0.1.1|4|Gi0/1")
    (row,) = run("ne.raw.lldp", path)["data"]
    assert (row["local_interface_uid"], row["local_if_index"]) == (uid("Gi1/0/1"), 8)


# --- templates -----------------------------------------------------------------------------------------------------

def test_catalyst_templates_hold_the_catalyst_producers():
    manifest = json.loads((ROOT / "templates/source/datasets.json").read_text(encoding="utf-8"))
    for template in ("ne_cisco_catalyst_ios_xe_switch", "ne_cisco_catalyst_ios_switch"):
        keys = {e["raw_key"] for e in manifest["datasets"] if _common.belongs(e, template)}
        assert {"ne.raw.if.inventory.cisco", "ne.raw.vlan.cisco", "ne.raw.lag.cisco", "ne.raw.hw.catalyst",
                "ne.raw.poe.cisco", "ne.raw.poe.power.cisco"} <= keys
        assert not keys & {"ne.raw.if.inventory", "ne.raw.vlan", "ne.raw.lag", "ne.raw.poe", "ne.raw.poe.ifindex"}
    generic = {e["raw_key"] for e in manifest["datasets"] if _common.belongs(e, "ne__generic_switch")}
    assert {"ne.raw.if.inventory", "ne.raw.vlan", "ne.raw.lag"} <= generic and not any(".cisco" in k for k in generic)
