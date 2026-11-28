# Cisco Catalyst

Status: **two templates, tested on public captures only.** No walk of ours exists. [MATRIX.md](../../../docs/qualification/MATRIX.md) lists each model and firmware, and what its public capture showed.

| Template | For | Selection (sysDescr) |
|---|---|---|
| `ne_cisco_catalyst_ios_xe_switch` | IOS XE 16 and later: Catalyst 9200, 9300, 9400, 9500 and 9600, and the 3650 and 3850 on 16.x | contains `IOS-XE`, `IOSXE`, `LINUX_IOSD` or `CAT3K_CAA` ([TEMPLATE_SELECTION.md](../TEMPLATE_SELECTION.md)) |
| `ne_cisco_catalyst_ios_switch` | Classic IOS: 2960-X, 2960-XR, 2960-L, 2960-Plus, 3560-X, 3750-X and Catalyst 1000 | `Cisco IOS Software` or `IOS (tm)` without those |

The split follows the MIB layouts, not the model names. Classic IOS reports one CPU row for the whole stack and only the IOSd memory pools. IOS XE reports a CPU row, with the platform's memory, per stack member or supervisor. IOS XE 3.x (3650/3850 03.xx, 4500 Sup7/8) answers almost nothing in every public capture, and is not claimed.

## How Catalyst differs from the standard MIBs

Each difference has a Catalyst producer in [datasets.json](../../source/datasets.json):

| Dataset | Catalyst | Producer |
|---|---|---|
| VLAN | No Q-BRIDGE-MIB in any support list or capture. CISCO-VTP-MIB `vtpVlanTable` lists the VLANs; `vlanTrunkPortTable` gives trunks (allowed-VLAN bitmaps by VLAN ID, native VLAN, trunking status); CISCO-VLAN-MEMBERSHIP-MIB `vmVlan` gives access ports. All are indexed by ifIndex. | `cisco-vtp` (`vtp.js`) |
| LAG | Port-channels are propVirtual(53), not ieee8023adLag(161). A type-53 interface counts when every active ifStack lower layer is an Ethernet port, which leaves out StackPort/StackSub and SVIs. CISCO-PAGP-MIB `pagpGroupIfIndex` adds PAgP and static (`on`) bundles, and `pagpEthcOperationMode` names the mode. | `cisco-lag` (`lag.js` options) |
| Interfaces | `entPhysicalParentRelPos` does not number stack members: a 2960-X stack reports 0, 2 and 3. A member is `cswSwitchNumCurrent` where reported, otherwise the chassis index Catalyst gives member N (N × 1000 on IOS XE, N × 1000 + 1 on IOS). A StackWise Virtual pair (chassis 2 and 500) keeps its relative positions. | `cisco-if-inventory` (`interfaces.js` option) |
| PoE | A PSE port is numbered within its stack unit or line-card slot (port 3/47 is unit 3, port 47), not by ifIndex. On the 2960-X capture, `cpeExtPsePortEntPhyIndex` → `entAliasMappingIdentifier` → ifIndex joins all 120 PSE ports to their interfaces. `cpeExtPsePortPwrConsumption` is the power the device draws. | `cisco-poe`, `cisco-poe-power` (`poe.js` options) |
| Hardware | CISCO-ENVMON-MIB temperature, fans and supplies (the device's verdicts; the shutdown temperature only). CPU from CISCO-PROCESS-MIB: IOS XE's active member is the row whose `cpmCPUTotalPhysicalIndex` is the chassis `cswSwitchRole` calls master. Memory from that CPU row (IOS XE platform RAM), otherwise the processor pool (classic IOS). | `cisco-catalyst-hardware` (`envmon.js` + `catalyst.js`) |
| LLDP | `lldpLocPortId` is the short interface name. Where a capture lacks the subtype column, an exact, unique ifName match places the port (shared `lldp.js`). LLDP is off until `lldp run`; CDP is not read. | standard |
| STP | BRIDGE-MIB answers in the default SNMP context only, which under PVST+ is VLAN 1. Other VLANs need `community@vlan` or a v3 context, which a native item cannot select. | standard |

## Limits

- **Per-VLAN spanning tree.** Only VLAN 1 (or the CIST under MST) is collected. A per-VLAN design would need the Python proxy fallback.
- **CPU on modular and StackWise Virtual systems.** The CPU rows name a supervisor CPU entity, and placing it in its chassis needs the whole ENTITY containment tree, which the 5-minute hardware walk does not read. The lowest-indexed CPU is reported, with the warning `cpu_member_unresolved`.
- **Large chassis.** The C9407R StackWise Virtual capture's interface inventory is larger than Zabbix stores in one text value, so it fails with `snapshot_too_large` until the inventory snapshot is split.
- **PoE pools.** On a 9400, line-card PSE groups share a chassis power pool, so each group's budget is the pool's. Do not add group budgets together.
- **Not collected:** CDP, optics (CISCO-ENTITY-SENSOR DOM), CISCO-ENTITY-SENSOR thresholds (the fixed IOS XE platforms publish inconsistent low thresholds), module and fan-tray FRU states, and stack-member roles as hardware parts.
- **Never walk** ENTITY-MIB `entLogicalTable` (1.3.6.1.2.1.47.1.2): `entLogicalCommunity` returns each context's community string. `capture_walk.py` refuses it.

## Captures still needed

One per model and firmware, with `capture_walk.py`, adding `--extra-subtree` for 1.3.6.1.4.1.9.9.46 (VTP), 9.9.68 (VLAN membership), 9.9.98 (PAgP), 9.9.109 (CPU), 9.9.48 (memory pools), 9.9.402 (PoE extension), 9.9.500 (StackWise) and 9.9.13 (ENVMON). Priorities:

1. A current Catalyst 9300 or 9200 stack on 17.12 or later, with PoE devices attached, LLDP enabled, and one LACP, one PAgP and one static port-channel, one of them across members. These settle the trunk bitmaps, `cswSwitchNumCurrent`, the PSE port table and whether PAgP members appear in IEEE8023-LAG-MIB.
2. A Catalyst 1000 (no capture of any kind exists).
3. A 9300X with 802.3bt devices (classes 5 to 8 have no RFC 3621 encoding).
4. A 2960-X on 15.2(7)E: does pethMainPse cover each stack unit, and is consumption drawn or allocated power?
5. Fault states: a supply removed, a fan failed, an overtemperature.
