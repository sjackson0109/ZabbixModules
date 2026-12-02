# Changelog

All notable changes are recorded here. Versions follow [Semantic Versioning](https://semver.org/); the current version is in [`VERSION`](VERSION).

## [Unreleased]

## [2.5.1] - 2026-12-02

This release supersedes unpublished 2.5.0; no functional changes beyond those listed below.

### Added
- `{$NE.SNMP.TIMEOUT}` (10s), the timeout of every switch walk. It is on every Network Explorer template, and on the LLDP walk of the per-AP Wi-Fi templates. Zabbix 7.4.16, 7.0.32 and earlier count a walk's five retries across the whole walk, not per request ([ZBX-27224](https://support.zabbix.com/browse/ZBX-27224), fixed for 7.4.17 and 7.0.33). So a walk ends after six timeouts in total, even while the switch is answering: 18 s at Zabbix's 3s default, and a minute at 10s.
  - Raise the macro on a host whose walks fail with `walk_partial`, or lower it to give up sooner on devices that do not answer.
  - Lab-checked on Zabbix 7.0.20 and 7.4.3. The templates import with it, and a host value of 2s or 6s made a walk to an address that never answers fail after about 6 × 2 s or 6 × 6 s.

### Changed
- Switch walks no longer use the proxy's or server's SNMP agent timeout. **If you raised that timeout above 10s for Network Explorer, set `{$NE.SNMP.TIMEOUT}` to the same value when you upgrade.** Set it globally (Administration → General → Macros) or on those hosts; otherwise their walks get less time than before. A server or proxy raised to 10s only for Network Explorer can go back to its default. Wi-Fi Explorer's own walks still use the proxy's timeout.
- `tests/js/run_normaliser.cjs --template <name>` and `qualify.py classify` now replay a capture with the walk that template makes.

### Fixed
- On large Cisco Small Business switches, the LAG and interface inventory datasets failed with `walk_partial` at OID `1.3.6.1.2.1.31.1.2.1.3` (ifStackTable). On a 7.4.16 test server, 25 of 280 of these walks across seven SG350X and SG350XG switches ran out of time at exactly 6 × the timeout, with the switch still answering every request.
  - **Why the walk was so long:** RADLAN firmware fills ifStackTable with every VLAN interface over every port and LAG. That is 13,392 of the SG350XG-24F's 15,445 LAG rows. It never puts a port-channel above its members, so neither the LAG nor the interface normaliser could use it.
  - **The fix:** the Cisco Small Business, SG300 and Dell X Series templates leave ifStackTable out of those two walks. On the SG350XG-24F capture, the LAG walk drops from about 1,548 requests to 208, and the inventory walk from 1,743 to 403. At the 0.07–0.15 s per request measured on the test server, that inventory walk still takes about 30–60 s, so the largest of these switches may need `{$NE.SNMP.TIMEOUT}` above 10s.
  - **What changes in the data:** on all 14 RADLAN captures, the LAGs and their members come out unchanged. The only other change is on the SG300 capture: 8 ports in a single VLAN no longer give that VLAN's interface as `stack_parent_uid`, a field meant for a LAG or sub-interface parent.
  - The other templates still walk ifStackTable: on Catalyst it is how port-channel members are found.

## [2.5.0] - 2026-12-02

### Added
- `{$NE.SNMP.TIMEOUT}` (10s), the timeout of every switch walk. It is on every Network Explorer template, and on the LLDP walk of the per-AP Wi-Fi templates. Zabbix 7.4.16, 7.0.32 and earlier count a walk's five retries across the whole walk, not per request ([ZBX-27224](https://support.zabbix.com/browse/ZBX-27224), fixed for 7.4.17 and 7.0.33). So a walk ends after six timeouts in total, even while the switch is answering: 18 s at Zabbix's 3s default, and a minute at 10s.
  - Raise the macro on a host whose walks fail with `walk_partial`, or lower it to give up sooner on devices that do not answer.
  - Lab-checked on Zabbix 7.0.20 and 7.4.3. The templates import with it, and a host value of 2s or 6s made a walk to an address that never answers fail after about 6 × 2 s or 6 × 6 s.

### Changed
- Switch walks no longer use the proxy's or server's SNMP agent timeout. **If you raised that timeout above 10s for Network Explorer, set `{$NE.SNMP.TIMEOUT}` to the same value when you upgrade.** Set it globally (Administration → General → Macros) or on those hosts; otherwise their walks get less time than before. A server or proxy raised to 10s only for Network Explorer can go back to its default. Wi-Fi Explorer's own walks still use the proxy's timeout.
- `tests/js/run_normaliser.cjs --template <name>` and `qualify.py classify` now replay a capture with the walk that template makes.

### Fixed
- On large Cisco Small Business switches, the LAG and interface inventory datasets failed with `walk_partial` at OID `1.3.6.1.2.1.31.1.2.1.3` (ifStackTable). On a 7.4.16 test server, 25 of 280 of these walks across seven SG350X and SG350XG switches ran out of time at exactly 6 × the timeout, with the switch still answering every request.
  - **Why the walk was so long:** RADLAN firmware fills ifStackTable with every VLAN interface over every port and LAG. That is 13,392 of the SG350XG-24F's 15,445 LAG rows. It never puts a port-channel above its members, so neither the LAG nor the interface normaliser could use it.
  - **The fix:** the Cisco Small Business, SG300 and Dell X Series templates leave ifStackTable out of those two walks. On the SG350XG-24F capture, the LAG walk drops from about 1,548 requests to 208, and the inventory walk from 1,743 to 403. At the 0.07–0.15 s per request measured on the test server, that inventory walk still takes about 30–60 s, so the largest of these switches may need `{$NE.SNMP.TIMEOUT}` above 10s.
  - **What changes in the data:** on all 14 RADLAN captures, the LAGs and their members come out unchanged. The only other change is on the SG300 capture: 8 ports in a single VLAN no longer give that VLAN's interface as `stack_parent_uid`, a field meant for a LAG or sub-interface parent.
  - The other templates still walk ifStackTable: on Catalyst it is how port-channel members are found.

## [2.4.2] - 2026-11-30

### Fixed
- The Cisco Small Business, SG300 and Dell X Series templates reported no temperatures. Their hardware outcome was `partial` with `layout_mismatch` on every switch, so the dataset never counted as a success. Zabbix prints a TimeTicks value in walk output as a bare number: it walks with net-snmp's numeric TimeTicks option. The hardware producer recognises its table's layout by the TimeTicks column, and the walk parser left that column untyped, so the layout never matched. The parser now types an untyped number as TimeTicks, because no other SNMP type prints that way. CPU, fans and power supplies were reported throughout. Temperatures were missing on every one of these switches from 2.3.0 to 2.4.1.
- The test harness printed TimeTicks as `Timeticks: N`, the form `snmpwalk` prints by default, so tests passed on captures that real Zabbix would have failed. It now prints them as Zabbix does, and the hardware tests fail without the parser fix. The qualification matrix rows for these templates had listed hardware as tested; it now holds in Zabbix too.

## [2.4.1] - 2026-11-29

### Fixed
- The two Catalyst templates in 2.4.0, `ne_cisco_catalyst_ios_switch` and `ne_cisco_catalyst_ios_xe_switch`, cannot be imported. Zabbix rejects them with `Invalid parameter "/10/snmp_oid": value is too long`, because their hardware walk lists 736 characters of OIDs and Zabbix allows 512. The walk now reads its five tables whole, in 179 characters, and collects the same data. The other 2.4.0 templates import and work as released.
- Nothing had imported those two templates into a real Zabbix, because the compatibility lab imported a hand-kept list of switch templates. It now imports every template the manifest defines, and fails on any generated template it does not check. The generator and a unit test also reject an SNMP OID over 512 characters.

## [2.4.0] - 2026-11-29

### Added
- Two Cisco Catalyst switch templates, each linked on its own instead of the Generic Switch. `ne_cisco_catalyst_ios_xe_switch` covers IOS XE 16 and later (Catalyst 9200 to 9600, and the 3650 and 3850 on 16.x); `ne_cisco_catalyst_ios_switch` covers classic IOS (the 2960 family, 3560/3750 and Catalyst 1000). Catalyst differs from the standard MIBs, and each template reads it the Catalyst way:
  - VLANs from CISCO-VTP-MIB and CISCO-VLAN-MEMBERSHIP-MIB: Catalyst has no Q-BRIDGE-MIB, so the Generic Switch finds no VLANs on it.
  - Port-channels as propVirtual(53) interfaces with Ethernet members in ifStackTable, plus PAgP and static bundles from CISCO-PAGP-MIB. The Generic Switch finds none, because it looks for ifType 161.
  - Stack members numbered as Catalyst numbers them. ENTITY-MIB's relative positions put a 2960-X stack's switch 1 at member 0 and a standalone 9300 at 0.
  - PoE ports joined to their interfaces through ENTITY-MIB, with the power each port's device draws.
  - Hardware health: temperature, fans and power supplies (CISCO-ENVMON-MIB), and the CPU and memory of the active stack member (CISCO-PROCESS-MIB, CISCO-MEMORY-POOL-MIB).

  Spanning tree covers VLAN 1 only: per-VLAN instances need SNMP contexts, which native items cannot select. [Choosing a template](templates/specifications/TEMPLATE_SELECTION.md) says which switch takes which template; a Catalyst 1200 or 1300 stays on the Small Business template.
- A qualification state, *Public capture tested*. It means our normalisers produced the capability from a walk of a real device that another project published. The evidence cites the walk (project, commit, path, SHA-256) and keeps only the derived outcome, never the walk, which stays under its own licence. `qualify.py classify --public` writes it, and `qualify.py verify-public` re-checks it against local copies. The matrix lists eleven Catalyst models and firmware tested this way on LibreNMS's snmpsim captures.

### Changed
- `capture_walk.py` refuses subtrees that return credentials, on their own or inside a wider subtree. These are ENTITY-MIB `entLogicalCommunity`, the SNMPv3 framework tables, NET-SNMP's agent MIBs and HP-VSF-VC-MIB's SNMP community. It also refuses whole vendor trees.
- The shared normalisers gained options for vendors that bend the standard MIBs. The LAG producer can count other interface types as bundles, and read CISCO-PAGP-MIB. The VLAN producer can read a PVID table indexed by ifIndex (HPE Comware). The PoE producer can join ports through ENTITY-MIB. The interface inventory can apply Catalyst stack numbering. The existing templates use none of these options. One change applies to every template: an LLDP local port whose agent reports no subtype is now placed by an exact, unique ifName, where before it was left unplaced. The output of every template is unchanged on every committed capture.
- The anonymiser and the evidence checks treat CISCO-VTP-MIB `vtpVlanName` as a VLAN name.

## [2.3.3] - 2026-11-28

### Fixed
- Port Capability, which the vendor templates ship disabled, was reported on every switch as a `Failed` dataset with `item_disabled`, plus a warning finding. An optional dataset whose items are all disabled is now not collected, so it has no outcome and no finding. A core dataset (device, interfaces, LLDP, LAG) that is turned off is still reported.
- A switch whose `ifNumber` disagrees with its interface table raised "Interfaces collection skipped some rows" (`interface_count_mismatch`), though no row was skipped: every row the table holds is walked. It remains a diagnostic on the Data Quality widget, but it no longer raises a finding.
- "Spanning-tree root differs from its neighbours" compared a switch's stale STP observation, saying it "sees" a root it may no longer see. Only a current observation is compared now.

### Changed
- A collection finding names its error codes, such as "Outcome: failed (collection_failed); observation: current.", so an exported findings file shows why each dataset failed.
- A failed SNMP walk now says how it failed, not only `collection_failed`. The raw walk items match Zabbix's error to a fixed value, and copy no text, because Zabbix's text names the device's address. A walk that stopped part-way is `walk_partial`, and its finding names which of the walk's own OIDs it stopped in: "Outcome: failed (walk_partial at OID 1.0.8802.1.1.2.1.4.1.1)". The other codes are `walk_oid_loop` and `snmp_error`; any other error stays `collection_failed`. On a test server with Cisco Small Business switches, the LLDP, LAG, STP, VLAN and device walks failed on about half the switches, and the receipts could not say why. Zabbix discards the whole walk when one of its OIDs still times out after its retries (ZBX-27224). Deployment guide, section 6, has what to check.
- Unresolved LLDP neighbours that are endpoints no longer raise a finding each. Endpoints are phones, access points, stations, and neighbours that enable no forwarding capability. They stay in the topology and in the unresolved count. A neighbour that may be a switch, router or relay, or whose capabilities were not collected, still raises one. On that test server's counts, about a dozen of 179 such findings remain.
- The host dashboard's Port panel no longer repeats the selected port's record below its grid. The Interface detail widget beside the panel already shows it. The Port panel has a new option, *Show interface details*. It is on by default, so a panel on a dashboard without an Interface detail widget keeps its own record. The template's host dashboard turns it off. Modules and templates can be upgraded in either order: until the modules are upgraded, the panel ignores the option.

## [2.3.2] - 2026-11-25

These changes were prepared as 2.3.1, which was not released.

### Fixed
- A switch with many interfaces, such as a Dell N4064 (192 interfaces, 128 of them port-channels), reported its interface dataset `Failed` with `invalid_json`, and its Ports page drew no port grid: the 68 KB interface inventory snapshot was over Zabbix's 65,535-byte text limit, so the stored JSON was cut short. Stored snapshot rows are now packed (deployment guide, section 5.3; canonical schema, "Packed rows"), about half the size: that switch's largest snapshot is 31.5 KB. Upgrade the frontend modules first (they read both forms), then the templates: 2.3.0 frontend modules read packed snapshots as invalid.
- On the same Dell N4064, the VLAN walk's JavaScript ran past Zabbix's 10-second script limit, so its VLAN items were not supported with `RangeError: execution timeout`. The walk parser and the port-bitmap decoding are rewritten to do less work per character in Duktape: that normaliser now runs in about a third of the time (0.13 s to 0.04 s in Duktape on the captured walk), with identical output on every captured and synthetic walk.

### Changed
- A dataset too large to store whole, even packed, is a failed attempt with the error code `snapshot_too_large`, never a value cut short; its last complete snapshot is kept and its staleness alert fires.
- The topology warns when drawn switches have no `ne.domain` host tag, which is why it shows no links between them.
- The scope summary counts only LAGs with member ports; Dell switches list every port-channel they could configure (128 on an N4064).

## [2.3.0] - 2026-11-24

### Added
- The first vendor switch templates, each linked on its own instead of the Generic Switch, carrying everything the Generic Switch collects plus hardware health:
  - `ne_cisco_small_business_switch`: SG350, SG350X, SG350XG, CBS350, C1200 and C1300.
  - `ne_cisco_sg300_switch`: SG300 on firmware 1.4.
  - `ne_dell_n_series_switch`: Dell N-Series on DNOS 6.
  - `ne_dell_x_series_switch`: Dell X-Series.
  - `ne_cisco_cbs220_switch`: Cisco Business 220 (Realtek-based firmware without the Small Business MIBs). Its hardware health reads CISCO-ENVMON-MIB, which Cisco's data sheet lists; it ships disabled, because the CBS220-24P-4G on firmware 2.0.2.15 answers that MIB with no-such-object.
  Vendor templates are named `ne_<vendor>_<series>_switch`, and their visible name is `Network Explorer - ` and the same words in Title Case (`Network Explorer - Cisco Small Business Switch`). Each carries Port Capability disabled, because none of the captured models implements MAU-MIB. Moving a switch from the Generic Switch to a vendor template keeps its items and history (deployment guide, section 8.6).
- The `hardware` dataset (canonical schema 1.2; the 1.1 datasets are unchanged) reports overall status, CPU, memory, power supplies, fans and temperature sensors per stack unit as the device judges them, against the device's own thresholds. Present parts are discovered (`ne.hw.psu.discovery`, `ne.hw.fan.discovery`, `ne.hw.temp.discovery`). CPU and memory alert on `{$NE.HW.CPU.UTIL.*}` and `{$NE.HW.MEMORY.UTIL.*}`. See [HARDWARE.md](templates/specifications/HARDWARE.md).
- The `poe` dataset (canonical schema 1.2), in every switch template: each PSE unit's budget, consumption, usage threshold and status, and each PoE port's detection status, class, priority and RFC 3621 counters, from POWER-ETHERNET-MIB. Units and ports are discovered (`ne.poe.pse.discovery`, `ne.poe.port.discovery`); a unit that reports a fault or reaches the device's own usage threshold, and a port that reports a fault, raise a problem. The Cisco, CBS220 and Dell N-Series templates name each port after its interface, which their captures show is numbered by ifIndex, and the Cisco ones add the power each port draws (CISCOSB-POE-MIB). A switch without PoE reports the dataset unsupported. See [POE.md](templates/specifications/POE.md).
- `tools/mib/collect_mibs.py` rebuilds `mib/` locally from the Observium Community Edition: the CISCOSB, RADLAN, Dell (N-Series, X-Series, PowerEdge VRTX switch module and chassis controller, S-Series), Force10, FASTPATH and UCD modules, plus the standard modules they import. It also takes CISCO-ENVMON-MIB alone from the Cisco folder, for the CBS220. Only `mib/README.md` and `mib/SHA256SUMS` are published; the modules stay with their authors' copyright.
- `tools/qualification/anonymise.py` and 17 anonymised captured walks of Cisco Small Business, Cisco Catalyst 1200/1300, Dell N-Series and Dell X-Series switches under `tests/fixtures/qualification/`, with their rows in the qualification matrix.
- Qualification: Hardware and PoE columns in the matrix. Evidence may name the switch template whose producers classify its walk (`template`; `qualify.py classify --template`), so vendor producers are judged on the devices they are for. A producer the template lacks is `not_collected`, and one whose subtree the capture never walked is `not_walked`; neither supports a state.

### Changed
- Collection and storage, to cut SNMP traffic and database writes (deployment guide, section 5.3):
  - Each switch dataset is polled as often as what it reads changes: interface status every 2.5 minutes (was 1), speed and duplex in a new link walk every 15 minutes, spanning tree every 5 (was 2), LLDP and LAG every 15 (was 5), VLAN every 30 (was 10), port capability every 6 hours (was 15 minutes), PoE status every 5 and PoE power, a new walk, every 15. Wi-Fi SSIDs every 15 minutes (was 5).
  - States, JSON snapshots, attempt receipts and discovery lists are stored only when they change and every `{$NE.HEARTBEAT}` / `{$WE.HEARTBEAT}` (2h); Zabbix drops the repeats on the proxy. Readings are stored every poll. About 96% fewer stored values and 98% less text per switch.
  - Stored JSON carries no timestamps: the frontend takes them from Zabbix (`StoredEnvelope.php`; canonical schema, "Stored form"). Switch attempt items keep receipts, as the Wi-Fi ones already did.
  - Every walk feeds one unstored `ne.normalised[...]` item, from which discovery, states and readings are derived.
  - Snapshots and receipts are kept `{$NE.SNAPSHOT.HISTORY}` (2d); trends of readings `{$NE.TRENDS}` (180d), and `{$WE.CAPACITY.TRENDS}` is 180d; states keep no trends.
  - The below-expected-speed alert fires at a link poll; `{$NE.IF.SPEED.DEGRADED_FOR}` is retired.
- **Breaking (installation):** every native template is its own file, named after it, in place of `network_explorer_snmp.yaml` and `wifi_explorer_snmp.yaml`, and is named after its product: `ne_` (Network Explorer, switches) or `we_` (Wi-Fi Explorer, access points), then its words in lowercase. The visible name is the product's name and the same words in Title Case. Each product's generic template has a double underscore, which sorts it and its file first.
  - `Network Explorer - Generic Switch` is now `ne__generic_switch`, still shown as Network Explorer - Generic Switch.
  - `Wi-Fi Explorer - Generic AP` is now `we__generic_access_point` (Wi-Fi Explorer - Generic Access Point).
  - `Wi-Fi Explorer - Aruba Instant VC by SNMP` is now `we_aruba_instant_virtual_controller` (Wi-Fi Explorer - Aruba Instant Virtual Controller), and `Wi-Fi Explorer - Aruba Instant AP by SNMP` is now `we_aruba_instant_access_point` (Wi-Fi Explorer - Aruba Instant Access Point).
  - `Network Explorer - LLDP for access points` is retired. Its LLDP items are now part of `we__generic_access_point` and `we_aruba_instant_access_point`, so an access point's host needs one template to confirm its uplink. On a host linked to it, unlink it without clearing before importing, and its items keep their history (deployment guide, section 8.5).

  Every other template keeps its UUIDs, so importing its file over 2.2.0 renames it in place with its host links, items, history and host dashboard (deployment guide, section 8.5). Item keys are unchanged.

### Fixed
- LAG: a port that reports its own ifIndex as its attached aggregator (every unbundled port on Cisco Small Business and Dell X-Series) is an individual port. It was reported as `lag_aggregator_unresolved`, which kept the LAG dataset partial and raised the stale-LAG trigger on those switches.
- Device: a stack's empty slots (chassis entities with no name, model or serial) are no longer listed as stack members.

## [2.2.0] - 2026-10-16

### Added
- `Wi-Fi Explorer - Generic AP`, the vendor-neutral Wi-Fi template, the counterpart of `Network Explorer - Generic Switch`. It is linked to one host per access point, at the AP's own address, and reads standard MIBs only: SNMPv2-MIB, IF-MIB, the IEEE 802.11 MIB (radios, channel, transmit power, BSSID, SSID), ENTITY-MIB (model, serial, firmware), HOST-RESOURCES-MIB (CPU, memory) and IP-MIB. It feeds the `device`, `ap_inventory`, `ap_state`, `radio_inventory`, `radio_state` and `ssid` datasets, the AP and radio capacity items, and a host dashboard of radios up by band built from Zabbix's own widgets. No standard MIB lists clients, measured channel utilisation, noise floor or RF neighbours, so it has no items for them and those fields stay unknown; an agent without the IEEE 802.11 MIB reports every dataset as unsupported (`not_wifi_ap`).

### Changed
- The Aruba Instant templates are now the first vendor Wi-Fi templates, complementing the generic one, rather than the only Wi-Fi template. Their names, keys and UUIDs are unchanged, so importing over 2.1.0 updates them in place.
- The [Wi-Fi template requirements](docs/wifi-explorer/TEMPLATE_REQUIREMENTS.md) describe the generic AP template and how vendor templates complement it, with its standard-MIB mapping next to the Aruba Instant one.

## [2.1.0] - 2026-10-15

### Changed
- `Network Explorer - Generic standard MIB` is renamed `Network Explorer - Generic Switch`, and vendor templates will be named `Network Explorer - <Vendor> <Series> Switch`. The template keeps its UUIDs, so importing over 2.0.0 renames it in place with its host links, items and history.
- Host dashboards are part of the device templates. `Network Explorer - Generic Switch` now carries the switch host dashboard (Ports, Topology, Findings), so the separate `Network Explorer - Host dashboard` template and `network_explorer_dashboard.yaml` are gone. Zabbix imports the dashboard whether or not the widget modules are enabled; until they are, it shows the widgets as inaccessible. Switches still linked to the old template show two dashboards until it is deleted (deployment guide, section 8.4).

### Added
- `Wi-Fi Explorer - Aruba Instant VC by SNMP` carries a cluster host dashboard built from Zabbix's own Item value and Graph widgets: APs up and down, clients and the most on one AP, average channel utilisation and radios up by band, from the `we.capacity.*` items. It needs no widget module.
- The Compatibility labs import both device templates with their dashboards on Zabbix 7.0, 7.2 and 7.4.
- The vendor template specifications ([CONTRACT.md](templates/specifications/CONTRACT.md), [family handoffs](templates/specifications/FAMILY_HANDOFFS.md), [Network Explorer](docs/network-explorer/TEMPLATE_REQUIREMENTS.md) and [Wi-Fi](docs/wifi-explorer/TEMPLATE_REQUIREMENTS.md) template requirements) describe one flat, generated template per device type named `Network Explorer - <Vendor> <Series> Switch`, carrying its host dashboard, instead of linked capability and dashboard templates.

## [2.0.0] - 2026-10-15

### Changed
- **Breaking (installation):** the switch templates are flat. `network_explorer_snmp.yaml` now holds `Network Explorer - Generic standard MIB`, one self-contained template per switch, and `Network Explorer - LLDP for access points`, for Wi-Fi access-point hosts. The thin `Network Explorer - Profile - Generic standard MIB` and the seven per-dataset templates it linked (`Base`, `Interfaces`, `Port Capability`, `LLDP`, `VLAN`, `STP`, `LAG`) are gone, so selecting the profile and its parts together can no longer fail with "would be linked twice". Item keys, intervals, macros, triggers and discovery are unchanged; dataset components stay shared in the generator source. Hosts are switched over without losing history as described in the deployment guide (section 8.3).
- Deployment guide: new first Docker option for zabbix-docker compose files, which already mount `${DATA_DIRECTORY}/usr/share/zabbix/modules/` read-only. The seven module directories are copied into that directory instead of being bind-mounted one by one, which there fails at container start with a read-only mount-point error; that error is now in troubleshooting.
- The deployment guide now installs Network Explorer and Wi-Fi Explorer as one package in one pass: seven module directories, both template files, `site` tags shared by switches and Wi-Fi hosts, Wi-Fi proxy reachability and timeouts, a new section on enrolling Aruba Instant clusters (cluster and AP hosts, client privacy macros, collection and page checks, floors, SSID intent and events), Wi-Fi steps in upgrade and rollback, and Wi-Fi troubleshooting.

## [1.4.0] - 2026-10-15

### Added
- Wi-Fi Explorer, Phase A ([roadmap](docs/wifi-explorer/ROADMAP.md)). A new optional frontend module, `wifiexplorer`, adds **Monitoring → Wi-Fi Explorer**: a site selector, overview (APs up, down, unknown and degraded; radios by band; channel utilisation per band; findings; data-source freshness), findings with evidence and next steps, AP inventory, AP and radio detail, and data quality. It reads through Network Explorer's permission-aware gateway, envelope validator and freshness rules, so a user sees only APs whose owner host they can read, and stale state is shown as unknown, never as up.
- `wifi-1.0` canonical schema (`schemas/wifi-envelope-1.0.schema.json`) with `device`, `ap_inventory`, `ap_state`, `radio_inventory` and `radio_state` datasets, and opaque AP and radio IDs derived from the AP MAC address.
- Native template `Wi-Fi Explorer - Aruba Instant VC by SNMP` for Zabbix 7.0, 7.2 and 7.4 (`templates/native/<version>/wifi_explorer_snmp.yaml`), generated by `templates/generate_wifi.py`. It reads AI-AP-MIB on the cluster's virtual controller, never guesses a radio band its channel does not prove, reports a member AP as unsupported, and carries no credential, API token or per-client item.
- Wi-Fi qualification: `qualify.py --product wifi` with its own [matrix](docs/qualification/WIFI_MATRIX.md) and evidence root, synthetic virtual-controller and member-AP evidence, and `capture_walk.py --profile aruba-instant`, which walks only the AI-AP-MIB objects Wi-Fi Explorer reads and sanitises AP names and serial numbers. Aruba Instant is Unqualified until sanitised real captures are added.
- A [review](docs/wifi-explorer/ARUBA_TEMPLATE_REVIEW.md) of an existing Aruba Instant template against the [Wi-Fi Explorer requirements](docs/wifi-explorer/REQUIREMENTS.md).
- Wi-Fi Explorer, Phases B–F ([design](docs/wifi-explorer/DESIGN.md#phases-bf-floors-rf-ssids-paths-impact-events-and-clients)):
  - **Configure** (Super admin): floors with optional plan images, AP placement by opaque AP ID, SSID intent (VLAN, where expected, bands), events and known BSSIDs, validated as one document and kept in the module configuration.
  - **Floor plans**: placed APs with status, band, channel, utilisation, client and neighbour overlays; shading between APs is labelled interpolation, never a survey; channel reuse backed by RF evidence.
  - **RF neighbours**: what each AP hears, from the new per-AP template `Wi-Fi Explorer - Aruba Instant AP by SNMP`, deduplicated by BSSID and bounded, classed from evidence while keeping the AP's own label; nothing is called malicious.
  - **SSIDs**: each cluster's SSIDs merged with declared intent; the VLAN is declared, never inferred, and per-AP broadcasting is labelled inferred.
  - Wired uplinks: each AP's switch port from switch-side LLDP and the AP's own LLDP, resolved with Network Explorer's identity rules (confirmed, one-sided, conflicting, ambiguous, unresolved).
  - **VLAN paths**: per SSID and AP, the declared VLAN checked port by port along the spanning-tree root ports to the root bridge, naming the first failing hop; stale, missing, disagreeing or MSTP-mapped evidence is never complete.
  - **Impact**: what a switch or port failure takes down (APs, SSIDs, VLANs, floors, clients now as an estimate), with LAG members and STP alternates considered.
  - **Events**: readiness checklists (SSID on air, APs up, VLAN paths, declared capacity, utilisation); credentials are listed as not checked.
  - **Clients**: one masked client snapshot per cluster (`{$WE.CLIENT.IDENTIFIERS}`: full, partial by default, or pseudonymised with the secret `{$WE.CLIENT.KEY}`), a search over what the policy kept, a trace to AP, radio, uplink and VLAN paths, and a sampled association timeline from snapshot history.
- `wifi-1.0` gains the `ssid`, `client` and `rf_neighbour` datasets.
- Wi-Fi Explorer, Phase G without hardware ([design](docs/wifi-explorer/DESIGN.md#phase-g-without-hardware-capacity-storage-rf-overlap-large-sites-section-36)):
  - **Capacity**: clients, the busiest AP, APs up and down and channel utilisation per band over the last day, month or year, from hourly trends of 13 new per-cluster `we.capacity.*` items (`{$WE.CAPACITY.HISTORY}`, `{$WE.CAPACITY.TRENDS}`). Hours without a complete observation are gaps, never zeros.
  - Storage: a complete attempt is stored as a receipt without its rows (`data_rows`, `data_omitted` in `wifi-1.0`), about halving what each dataset writes, and every dataset's history is a macro (`{$WE.<DATASET>.HISTORY}`).
  - `wifi_channel_overlap`: an inferred finding for a strong neighbour on a different channel whose spectrum overlaps, from the 802.11 channel plan.
  - Large sites: a configuration too large for plain storage is packed, so about 2,300 AP placements fit instead of about 750.
  - Browser checks of the Wi-Fi pages in Chromium (`tests/browser/wifi.lab.cjs`), run by the Compatibility workflow.

### Fixed
- Wi-Fi Explorer review fixes:
  - Saving the configuration under **Configure** (or moving an AP on a floor plan) no longer leaves a document that fails to load when SSID intent is declared: the editor's document is stored, not the normalised form with derived SSID IDs.
  - VLAN paths and impact no longer treat stale LLDP as current cabling: a stale AP uplink makes the path unknown (`uplink_stale`), and a root-port link seen only in stale LLDP stops the walk (`upstream_link_stale`).
  - A LAG member failure is *degraded* only when another member is up now; with stale member state it cannot be assessed. STP alternates count only with current state, and when a whole switch fails, an alternate that leads back to it is not offered as a reroute.
  - Event readiness: capacity is unknown, not failed, while APs of unknown state could still serve; "SSID enabled" looks only at the event's own site; utilisation is *not checked*, never passed, when no radio reports it.
  - A port blocked by spanning tree gets spanning-tree advice instead of "add the VLAN".
  - RF neighbours heard only in stale snapshots are listed as stale with when they were last seen and are no longer counted as heard now.
  - The overview reads the wired model for a site, so its findings include uplink and VLAN path findings and no longer change when an AP is selected.
  - Client snapshots without `{$WE.CLIENT.KEY}` carry a `client_key_missing` warning, shown on the Clients tab, because an unkeyed ID can be traced back to the MAC address.
  - The client timeline reads history a few values at a time and stops at its 16 MB bound instead of loading up to 73 snapshots first.

### Changed
- Network Explorer page: the topology starts higher. The per-dataset collection notices are one summary line that opens only when a source needs review, the root-bridge note is in the legend, zoom, fit and reset float over the canvas corner, and Focus and Expand LAG member links are secondary buttons.
- Network Explorer topology: a switch with findings shows a count badge coloured by its worst severity (Zabbix's Warning yellow, Information blue), and a switch with a stale or failed collection source gets a dashed outline and a "stale data" label; both are in the legend and the node's accessible name.
- Wi-Fi Explorer Overview: findings list AP and radio problems first within each severity, collection problems last, and one host's failed and stale datasets share one row with the datasets behind a disclosure. Findings, their IDs and the tile count are unchanged.
- Wi-Fi Explorer Capacity: the clients chart spans the page with a value axis, gridlines, time labels, direct line labels and a hover value per period; the busiest hour is a neutral line rather than red dashes, and the 24-hour view draws a single hourly line.
- Wi-Fi Explorer Capacity: periods with data for fewer than half their hours are marked "partial", and the 95th percentile and AP counts move to a second table behind a disclosure.
- Wi-Fi Explorer Impact: before a switch is chosen, the tab lists the switches on AP paths ranked by the APs that would lose service if each failed on its own, with degraded and possibly rerouted APs and clients on those APs now; each switch links to its full assessment.
- Network Explorer interface detail opens with a summary of state, observed against intended speed (amber when reduced), VLAN mode and every LLDP peer with its remote port selectable; identifiers, MTU, MAC address and port-capability (MAU) evidence move into a collapsed Diagnostics section.
- Wi-Fi Explorer Clients: the "Client IDs are not keyed" warning is a highlighted callout that links each affected cluster to its host configuration.
- Network Explorer interface detail: a port with no stack member or slot says "Not placed" instead of "Unknown / Unknown / Unknown".
- Wi-Fi Explorer: each tab opens with one sentence, with the rest of its explanation behind an "About this view" disclosure.
- Wi-Fi Explorer Floor plans: a floor without a scale links a Super admin to the configuration editor where it is set.
- Both Explorers share one design system (`src/design/explorers.css`, documented in [COMPONENTS.md](docs/design/COMPONENTS.md)), shipped in every module by `scripts/sync_widget_assets.py`: status tones that pass WCAG AA in Zabbix's light and dark themes, Zabbix's severity fills, and spacing, type, radius and opacity scales, replacing about 120 colour literals. Wi-Fi Explorer now follows Zabbix's dark themes, and Warning is yellow in both modules (it was red in Wi-Fi Explorer).
- Shared components replace per-module copies: status tones, callouts and notes, legends (the port panel's is now mini port tiles), tabs (Capacity's range is a lighter sub-tab row), evidence badges (Network Explorer's link tables badge each link's confidence), the filter bar (labels above fields in both modules), disclosures, and one "Unknown" style for missing values. Network Explorer tables use Zabbix's list-table look, and link buttons are underlined only on hover.
- Wi-Fi Explorer KPI tiles follow one accent rule on every tab: none when healthy, yellow for something to review, red only when APs or radios are down.
- Port panel state colours left at the widget form's defaults follow the Zabbix theme; a colour someone chose still overrides. The form's defaults for degraded and no-data are the new tones.
- Design system follow-up ([component reference](docs/design/COMPONENTS.md)): the light ok, warning, unknown and accent tones are slightly darker so they pass WCAG AA on Zabbix's `#ebeef0` page background, not only on white (the port panel form defaults follow; earlier defaults still count as defaults). The topology legend's findings keys are mini badges with an explicit severity, including a red "worst is critical or high" entry. A warning callout opens with "Warning:". Network Explorer shows severity, collection outcome and freshness as capitalised words in the shared tones, as Wi-Fi Explorer does; CSV exports keep the raw values.
- `DatasetQuality::describe()` and `EnvelopeValidator::envelope()` are now public Network Explorer services, shared with Wi-Fi Explorer; Network Explorer's behaviour is unchanged.

## [1.3.0] - 2026-10-11

### Added
- Monitoring → Network Explorer is now the network-wide view, with no global dashboard needed. With no parameters it draws every permitted switch as a Layer 2 topology; Site, Domain, Management subnet and Seed device narrow it; a View selector switches between Layer 2, Spanning Tree and VLAN; switches, links and link ends are selectable, with device, link and interface detail in one panel; findings, collection quality and CSV/JSON exports follow the same scope. The view, VLAN and selected interface are kept in the address.
- Site scope from the administrator-controlled `site` host tag, beside `ne.domain`. Selectors list only values on hosts the user can read.
- `NetworkScope` and `NetworkService::buildScope()`, one validated scope for the page, the JSON route, exports and widgets.

- Hardware qualification framework. [`docs/qualification/MATRIX.md`](docs/qualification/MATRIX.md) records, per vendor, model and firmware, one state for each capability (Interfaces, ENTITY, MAU, LLDP, VLAN, STP, LAG): Unqualified, Lab simulated, Captured-walk tested, Partially qualified, Real-device qualified or Unsupported, with known limitations and cited evidence. `tools/qualification/qualify.py` classifies a walk by replaying it through the native template normalisers, checks that evidence is sanitised (documentation addresses only, sanitiser placeholders, no credentials in the manifest), and fails CI when a state is not backed by cited evidence or the rendered matrix is stale. Every real vendor family starts Unqualified; only the synthetic lab profile is Lab simulated. The [evidence workflow](docs/qualification/README.md) supersedes the earlier `qualification_level` vocabulary.

### Changed
- The default branch is `main` instead of `work`; releases are cut from `main`.
- Explorer UX. A scope summary above the topology counts the drawn switches, links, LAGs, findings by severity, stale and failed datasets and unresolved neighbours (only permitted, returned objects). Find switch suggests visible switch names; Enter or Focus centres the view on a match and selects it, stepping through further matches, and dims rather than hides the others. In Spanning Tree, a selected switch offers Show path to root, which follows observed root ports to the agreed root, highlights the switches and links on the way, lists each root-port hop and says where and why the evidence stops. In VLAN, a selected switch offers Trace VLAN from this switch beside the existing source selector; a plain selection never changes the trace. The address now also keeps the selected switch (`selected_hostid`), the selected link (`link`, an opaque link ID checked by the server) and the trace source (`trace`).
- Fleet scaling. The 300-switch budget now limits only what one view draws; peers are resolved against up to 1,000 permitted Network Explorer hosts in the scope's domains. Site, domain and fleet scopes look up Network Explorer membership by exact item key before any budget applies, so a peer far down a large domain's host list still resolves and servers sharing a site or domain tag never use up the budget. Hosts that are not drawn are read for their device and LLDP snapshots only. The whole fleet counts only hosts with Network Explorer items, so servers no longer use up the budget. A scope that would draw more than 300 switches is not drawn: the page and widgets say how many devices it holds and ask for a narrower site, domain or seed device (the management subnet annotates rather than narrows); a filter matching more than 20,000 permitted hosts says its devices cannot all be identified, findings and quality are not claimed, and exports refuse it. A domain larger than the identity budget raises a warning finding instead of the old information-level truncation notice.
- Topology layout v2 (page and Topology widget). Network Explorer uses a deterministic, topology-aware hierarchical layout instead of a square grid. Layer 2 is arranged in levels from a deterministic anchor in each connected component, preferring the current agreed spanning-tree root; Spanning Tree uses observed root ports to form a root-oriented hierarchy, keeps switches without a root-port path, or with root ports towards different switches, in a labelled unresolved area, and falls back to the Layer 2 placement when no root is agreed. Physical cross-links, including blocked ones, stay visible and are never inferred from placement. Components are laid out apart, a few barycentre passes reduce crossings, and positions stay put through selection, search, VLAN, trace, LAG and refresh changes.
- The topology has Zoom in, Zoom out, Fit topology and Reset view buttons, keyboard alternatives (+, −, arrows, F, 0) and background drag to pan, all inside a bounded canvas that no longer widens the page. Links stop at switch boxes, external peers fan out around their switch, selection adds a second outline, link ends and interface rings that do not rely on colour, long names end in an ellipsis, and a compact legend lists only what the drawing shows.
- Pull-request CI runs the Chromium renderer suite, with Playwright locked in `tests/browser/package-lock.json`.
- Zabbix 7.0, 7.2 and 7.4 compatibility labs run nightly, on pull requests that change the frontend, widgets, templates, schemas or lab, and before every release; a release is published only when all three pass.
- Release archives and `manifest.json` carry a signed build-provenance attestation beside `SHA256SUMS` (`gh attestation verify`).
- Every third-party GitHub Action is pinned to a commit SHA, with a test that keeps it so.
- The default Layer 2 view (page and Topology widget) marks the observed spanning-tree root bridge when the visible switches in its domain agree on it and its data is current. A disagreement marks none and is explained.
- The Topology widget's link details make both endpoint interfaces selectable; selecting one shows its interface detail and broadcasts its item, so a linked Interface Detail widget follows. Its view labels are now Layer 2, Spanning Tree and VLAN.
- Documentation matches the implementation: build status, decisions, design pack, frontend architecture and test plan mark superseded passages, the release process states that published releases are immutable and that the next release is 1.3.0, and a [roadmap](docs/network-explorer/ROADMAP.md) records the improvement programme, the backlog and the boundary between the frozen schema 1.0 collector and a future acquisition agent.
- Dashboard recipes are optional examples, not installation steps. The lab acceptance walkthrough runs on Monitoring → Network Explorer; its old fleet dashboard is gone, and a test-only widget fixture checks the Topology widget.

## [1.2.0] - 2026-10-08

### Added
- A tag-driven release workflow: pushing `vX.Y.Z` verifies the version, runs CI, builds the packages and publishes a GitHub release with checksums. `scripts/release.py` bumps every component version and moves the changelog for a release; see [RELEASING.md](docs/operations/RELEASING.md).
- Continuous integration for the Python, Node and PHP checks, on PHP 8.0 and 8.3 and Python 3.10 and 3.12.
- A `templates` release package with the native standard-MIB templates, schemas and dashboard recipes.
- A single `VERSION` file, with a test that keeps every module manifest, the collector and the template normalisers in step.
- A Duktape compile check for every JavaScript step in the native and LAB templates.
- 25G, 40G and 100G media types in the MAU capability table.
- Validation of LAG member state and mode.
- An MIT `LICENSE`, shipped in every release package.
- Optional `warnings` in schema 1.1 envelopes, shown in the Data quality widget and as an informational finding.

### Changed
- Schema 1.1 moved from `schemas/proposed/` to `schemas/`; it is the current schema, and 1.0 is still accepted.
- The collector names the exception class on stderr when a collection fails unexpectedly, and checks timestamps without optional packages.
- Widgets show a message instead of reading data when the Network Explorer module is disabled; the menu entry appears only for users who can open the page.
- The widget runtime and stylesheet have one source in `src/widget/`; topology search dims nodes instead of redrawing, and SVG colours follow the dark theme.
- Every finding has the same fields and one stable ID scheme.
- A normaliser error now produces a failed envelope instead of no envelope.
- The LAB replay templates discard failed collections the same way as the native templates.
- The restart trigger ignores the 497-day `sysUpTime` wrap.
- Collector runtime dependencies are pinned by hash.
- The Python collector is a frozen fallback on schema 1.0.
- A duplicate interface name, a row missing its status columns or an `ifNumber` mismatch no longer makes the whole interfaces dataset partial. The row is skipped or keeps unknown fields, and the snapshot stays current.

### Fixed
- A VLAN row without an interface no longer attaches to LLDP links with an unmapped local port.
- The CSV formula guard also applies to text that is not valid UTF-8.
- A failed inventory read is no longer reported as stale inventory.

## 1.0.0 scope

The first production-capable release covers the specification's acceptance criteria:

- Physical interfaces with state, speed and reduced negotiated speed; port placement by stack member, slot and media; configurable state colours.
- LLDP peers, navigation from a local port to its remote peer, and remote interface highlighting.
- Multi-switch physical topology with a configurable management subnet that annotates, and never hides, connected devices outside it.
- VLAN membership with tagged and untagged distinction, and inter-switch VLAN propagation.
- STP state overlay, and LAG members shown as one logical connection.
- Native Zabbix SNMP templates on standard MIBs for Zabbix 7.0, 7.2 and 7.4, plus an optional Python collector, all feeding one canonical model.
- Zabbix user permissions respected on every read, and collection failures and stale data shown distinctly.
