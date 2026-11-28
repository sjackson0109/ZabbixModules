# Choosing a switch's template

Each switch is linked to exactly one Network Explorer template. A vendor template replaces the Generic Switch; it never sits beside it. The template follows the switch's operating system, because the MIB layouts change with the firmware, not with the badge.

`sysObjectID` alone does not decide it. Vendors reuse one arc across operating systems, and some products report another family's arc. Decide by `sysObjectID` where an arc belongs to one template, and by `sysDescr` (1.3.6.1.2.1.1.1.0) where it does not.

## Rules

| Template | sysObjectID | sysDescr | Seen in evidence |
|---|---|---|---|
| `ne_cisco_small_business_switch` | 1.3.6.1.4.1.9.6.1.91, .94, .95, .1004 and .1006 (Cisco SB); 1.3.6.1.4.1.9.1.3222 and .3233 (Catalyst 1200 and 1300) | — | SG350, SG350X, SG350XG, CBS350, C1200, C1300 |
| `ne_cisco_sg300_switch` | 1.3.6.1.4.1.9.6.1.83 | — | SG300-28PP |
| `ne_cisco_cbs220_switch` | 1.3.6.1.4.1.9.6.1.1009 | — | CBS220-24P-4G |
| `ne_cisco_catalyst_ios_xe_switch` | under 1.3.6.1.4.1.9.1 | contains `IOS-XE`, `IOSXE`, `LINUX_IOSD` or `CAT3K_CAA` | public captures only |
| `ne_cisco_catalyst_ios_switch` | under 1.3.6.1.4.1.9.1 | contains `Cisco IOS Software` or `IOS (tm)`, and none of the IOS XE strings | public captures only |
| `ne_dell_n_series_switch` | 1.3.6.1.4.1.674.10895.3045, .3066 (and the other N-Series models) | starts `Dell Networking N` | N1548P, N4064 |
| `ne_dell_x_series_switch` | 1.3.6.1.4.1.674.10895.3073 (and the other X-Series models) | starts `Dell Networking X` | X1052 |
| `ne__generic_switch` | anything else | — | synthetic lab |

**Catalyst 1200 and 1300 are not Catalyst IOS.** They run the Cisco Small Business firmware, yet report sysObjectIDs under `ciscoProducts` (1.3.6.1.4.1.9.1), the same arc as Catalyst, and their sysDescr says "Catalyst 1200 Series Smart Switch". Their sysDescr never contains "IOS", so the sysDescr rule keeps them on the Small Business template. Never pick a Catalyst template by sysObjectID alone.

**A Catalyst stack reports a stack OID even when standalone.** A single C9300-48P reports 1.3.6.1.4.1.9.1.2494 (ciscoCat9300FixedSwitchStack), and a StackWise Virtual pair a virtual-stack OID. The model is in ENTITY-MIB (`entPhysicalModelName` of the chassis rows), which the device dataset reads.

## Arcs that later vendor templates must tell apart

From the vendor research behind the planned templates; none of these has a template yet:

- HP ProCurve and ArubaOS-Switch, Aruba Instant On, OfficeConnect 1820/1920S and HP stacks all report under 1.3.6.1.4.1.11.2.3.7.11.
- Extreme 1.3.6.1.4.1.1916 covers Switch Engine (EXOS), Fabric Engine (VOSS), SLX and ExtremeWare.
- Every current Zyxel switch reports 1.3.6.1.4.1.890.1.15.

## Zabbix network discovery

One discovery rule with an SNMP check on 1.3.6.1.2.1.1.1.0 (sysDescr), then one action per template. For Catalyst:

| Action | Conditions (custom expression) | Operation |
|---|---|---|
| Catalyst IOS XE | A: received value contains `IOS-XE`; B: contains `IOSXE`; C: contains `CAT3K_CAA`; D: contains `LINUX_IOSD`. Expression `A or B or C or D` | Link `ne_cisco_catalyst_ios_xe_switch` |
| Catalyst IOS | A: received value contains `Cisco IOS Software`; B: contains `IOS (tm)`; C, D, E, F: does not contain each IOS XE string. Expression `(A or B) and C and D and E and F` | Link `ne_cisco_catalyst_ios_switch` |

Zabbix joins conditions of one type with "or" under the default *And/Or* calculation, so the IOS action needs the custom expression for its "does not contain" conditions. The SNMP credentials belong on the host's SNMP interface; none of the templates carries any ([deployment guide, section 4](../../docs/operations/DEPLOYMENT_GUIDE.md#4-import-the-templates)). To move a switch that is already monitored from the Generic Switch to its vendor template, follow [section 8.6](../../docs/operations/DEPLOYMENT_GUIDE.md#86-moving-a-switch-from-the-generic-switch-to-a-vendor-template).
