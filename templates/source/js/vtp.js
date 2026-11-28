// CISCO-VTP-MIB + CISCO-VLAN-MEMBERSHIP-MIB walk -> canonical "vlan" rows, for Cisco Catalyst, which implements no
// Q-BRIDGE-MIB. Every table here is indexed by ifIndex, so no bridge-port mapping is needed (bridge_port is null).
//
// - VLANs: vtpVlanTable (index managementDomainIndex.vlanIndex). Only Ethernet VLANs are listed: the reserved
//   FDDI and Token Ring VLANs 1002-1005 have other vtpVlanTypes.
// - Trunk ports: vlanTrunkPortTable. A port trunks when vlanTrunkPortDynamicStatus is trunking(1); an agent without
//   that column trunks a port whose vlanTrunkPortEncapsulationOperType is isl(1) or dot1Q(4). The native VLAN is
//   untagged and the PVID. The allowed VLANs (vlanTrunkPortVlansEnabled, 2k, 3k and 4k: bitmaps by VLAN ID, most
//   significant bit first, the first octet holding VLANs 0-7) that exist in vtpVlanTable, less the native VLAN,
//   are tagged. Allowed VLANs that do not exist carry nothing, so they are not listed.
// - Access ports: vmMembershipTable vmVlan, the untagged VLAN and the PVID, for ports that are not trunking.
// Configured and current (pruned) membership are not told apart here: current_egress and current_untagged are null.

var VTP = {
    vlanState: '1.3.6.1.4.1.9.9.46.1.3.1.1.2',
    vlanType: '1.3.6.1.4.1.9.9.46.1.3.1.1.3',
    vlanName: '1.3.6.1.4.1.9.9.46.1.3.1.1.4',
    trunkEnabled: '1.3.6.1.4.1.9.9.46.1.6.1.1.4',
    trunkNative: '1.3.6.1.4.1.9.9.46.1.6.1.1.5',
    trunkStatus: '1.3.6.1.4.1.9.9.46.1.6.1.1.14',
    trunkEncap: '1.3.6.1.4.1.9.9.46.1.6.1.1.16',
    trunkEnabled2k: '1.3.6.1.4.1.9.9.46.1.6.1.1.17',
    trunkEnabled3k: '1.3.6.1.4.1.9.9.46.1.6.1.1.18',
    trunkEnabled4k: '1.3.6.1.4.1.9.9.46.1.6.1.1.19',
    vmVlan: '1.3.6.1.4.1.9.9.68.1.2.2.1.2'
};
// vtpVlanState: operational(1); suspended(2), mtuTooBigForDevice(3) and mtuTooBigForTrunk(4) carry no traffic.
var VTP_STATE = {1: 'permanent', 2: 'other', 3: 'other', 4: 'other'};

function normaliseCiscoVlan(walk, env) {
    var t = {}, key;
    for (key in VTP) {
        if (VTP.hasOwnProperty(key)) { t[key] = NE.table(walk, VTP[key]); }
    }
    if (!NE.has(walk, VTP.vlanState) && !NE.has(walk, VTP.trunkNative) && !NE.has(walk, VTP.vmVlan)) {
        throw {unsupported: 'The agent returned no CISCO-VTP-MIB or CISCO-VLAN-MEMBERSHIP-MIB VLAN tables.'};
    }
    var uids = NE.interfaceIndex(walk, env, true);
    var rows = [], vlans = {}, vid, k, m;
    for (k in t.vlanState) {
        if (!t.vlanState.hasOwnProperty(k) || !(m = /^[0-9]+\.([0-9]+)$/.exec(k))) { continue; }
        vid = parseInt(m[1], 10);
        var type = NE.int(t.vlanType[k] || null);
        if (vid < 1 || vid > 4094 || (type !== null ? type !== 1 : vid >= 1002 && vid <= 1005) || vlans[vid]) { continue; }
        vlans[vid] = {kind: 'vlan', vlan_id: vid, name: NE.text(t.vlanName[k] || null),
                      state: VTP_STATE[NE.int(t.vlanState[k])] || 'unknown'};
    }
    var vidList = Object.keys(vlans).map(function (x) { return parseInt(x, 10); }).sort(function (a, b) { return a - b; });
    for (var v = 0; v < vidList.length; v++) { rows.push(vlans[vidList[v]]); }

    var hasStatus = NE.has(walk, VTP.trunkStatus), hasEnabled = NE.has(walk, VTP.trunkEnabled);
    var ports = {};
    for (k in t.trunkNative) { if (t.trunkNative.hasOwnProperty(k)) { ports[k] = true; } }
    for (k in t.vmVlan) { if (t.vmVlan.hasOwnProperty(k)) { ports[k] = true; } }
    var portList = [];
    for (k in ports) { if (ports.hasOwnProperty(k) && /^[0-9]+$/.test(k)) { portList.push(parseInt(k, 10)); } }
    portList.sort(function (a, b) { return a - b; });
    var offsets = [[t.trunkEnabled, 0], [t.trunkEnabled2k, 1024], [t.trunkEnabled3k, 2048], [t.trunkEnabled4k, 3072]];

    for (var i = 0; i < portList.length; i++) {
        var p = String(portList[i]), uid = uids.hasOwnProperty(p) ? uids[p] : null;
        if (uid === null) {
            NE.warning(env, 'interface_unresolved', 'A port in the VLAN tables has no uniquely named interface; it is skipped.');
            continue;
        }
        var status = NE.int(t.trunkStatus[p] || null), encap = NE.int(t.trunkEncap[p] || null);
        var trunking = hasStatus ? status === 1 : encap === 1 || encap === 4;
        var native = NE.int(t.trunkNative[p] || null), access = NE.int(t.vmVlan[p] || null);
        var row = {kind: 'port', interface_uid: uid, bridge_port: null, mode: 'unknown', pvid: null,
                   tagged: null, untagged: null, forbidden: null, current_egress: null, current_untagged: null,
                   source: 'cisco-vtp'};
        if (trunking) {
            row.mode = 'trunk';
            row.pvid = native !== null && native >= 1 && native <= 4094 ? native : null;
            if (hasEnabled) {
                var allowed = {};
                for (var o = 0; o < offsets.length; o++) {
                    var bits = NE.hexBits(offsets[o][0][p] || null, offsets[o][1]);
                    for (var b = 0; b < bits.length; b++) { allowed[bits[b]] = true; }
                }
                row.tagged = NE.ranges(vidList.filter(function (x) { return allowed[x] && x !== row.pvid; }));
                row.untagged = NE.ranges(row.pvid !== null && allowed[row.pvid] ? [row.pvid] : []);
            }
            else {
                row.untagged = row.pvid !== null ? NE.ranges([row.pvid]) : null;
            }
        }
        else if (access !== null && access >= 1 && access <= 4094 && (hasStatus || encap !== 5)) {
            // A port still negotiating (encapsulation negotiating(5)) is neither trunk nor access yet.
            row.mode = 'access';
            row.pvid = access;
            row.tagged = '';
            row.untagged = NE.ranges([access]);
        }
        rows.push(row);
    }
    return rows;
}
