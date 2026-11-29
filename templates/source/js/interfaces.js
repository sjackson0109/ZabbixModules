// IF-MIB / ifXTable / EtherLike-MIB walk -> canonical "interfaces" rows.
// Used by the inventory walk (all columns), the status walk (status columns)
// and the link walk (speed and duplex); columns absent from a walk become null.

var IF_ADMIN = {1: 'up', 2: 'down', 3: 'testing'};
var IF_OPER = {1: 'up', 2: 'down', 3: 'testing', 4: 'unknown', 5: 'dormant', 6: 'not_present', 7: 'lower_layer_down'};
var IF_LOGICAL_TYPES = {24: true, 53: true, 131: true, 135: true, 136: true, 161: true};

// ENTITY-MIB classes: chassis 3, module 9, port 10, stack 11.
var ENT_CHASSIS = 3, ENT_MODULE = 9, ENT_PORT = 10, ENT_STACK = 11;

// CISCO-STACKWISE-MIB cswSwitchNumCurrent, indexed by each member's chassis entPhysicalIndex.
var CISCO_SWITCH_NUMBER = '1.3.6.1.4.1.9.9.500.1.2.1.1.1';

// The stack member number of a chassis entity in a stack. Standard agents give it as the chassis's
// entPhysicalParentRelPos. Cisco Catalyst does not: a 2960-X stack numbers its members 0, 2 and 3 there. For rule
// 'cisco-stackwise' the member is cswSwitchNumCurrent where the agent reports it, and otherwise follows the chassis
// index Catalyst gives member N: N x 1000 on IOS XE, N x 1000 + 1 on classic IOS. A chassis outside that numbering
// (a StackWise Virtual pair uses 2 and 500) keeps its entPhysicalParentRelPos.
function entityMember(t, node, rule, numbers) {
    if (rule === 'cisco-stackwise') {
        var number = NE.int(numbers[node] || null), index = parseInt(node, 10);
        if (number !== null && number >= 1) { return number; }
        if (index >= 1000 && (index % 1000 === 0 || index % 1000 === 1)) { return Math.floor(index / 1000); }
    }
    return NE.int(t.entRelPos[node] || null);
}

// ifIndex -> {member, slot, port} from entAliasMappingTable and the containment tree.
// Ports with no mapping, or whose tree does not reach a chassis, are left unplaced.
function entityPositions(t, rule, numbers) {
    var out = {}, chassisCount = 0, key;
    for (key in t.entClass) {
        if (t.entClass.hasOwnProperty(key) && NE.int(t.entClass[key]) === ENT_CHASSIS) { chassisCount++; }
    }
    for (key in t.entAlias) {
        if (!t.entAlias.hasOwnProperty(key)) { continue; }
        var target = /^\.?1\.3\.6\.1\.2\.1\.2\.2\.1\.1\.([0-9]+)$/.exec(t.entAlias[key].value);
        var ent = key.split('.')[0];
        if (!target || NE.int(t.entClass[ent] || null) !== ENT_PORT) { continue; }
        var slot = null, member = null, node = ent, depth = 0;
        while (depth++ < 16) {
            var parent = NE.int(t.entContained[node] || null);
            if (parent === null || parent === 0) { break; }
            node = String(parent);
            var cls = NE.int(t.entClass[node] || null);
            if (cls === ENT_MODULE && slot === null) { slot = NE.int(t.entRelPos[node] || null); }
            if (cls === ENT_CHASSIS) {
                var above = NE.int(t.entContained[node] || null);
                if (above !== null && NE.int(t.entClass[String(above)] || null) === ENT_STACK) {
                    member = entityMember(t, node, rule, numbers);
                }
                else if (chassisCount === 1) { member = 1; }
                break;
            }
        }
        if (member !== null && !out.hasOwnProperty(target[1])) {
            out[target[1]] = {member: member, slot: slot, port: NE.int(t.entRelPos[ent] || null)};
        }
    }
    return out;
}

// opts (optional): members, the stack-member rule ('cisco-stackwise'; see entityMember).
function normaliseInterfaces(walk, env, opts) {
    opts = opts || {};
    var t = {}, key;
    for (key in NE.IF) {
        if (NE.IF.hasOwnProperty(key)) { t[key] = NE.table(walk, NE.IF[key]); }
    }
    var uids = NE.interfaceIndex(walk, env);
    var uptime = NE.int(NE.scalar(walk, NE.UPTIME));
    var observed = Date.parse(env.attempted_at);
    var positions = entityPositions(t, opts.members || null,
                                    opts.members === 'cisco-stackwise' ? NE.table(walk, CISCO_SWITCH_NUMBER) : {});
    var parents = {};
    for (key in t.stack) {
        if (!t.stack.hasOwnProperty(key)) { continue; }
        var pair = key.split('.');
        if (pair.length === 2 && pair[0] !== '0' && pair[1] !== '0' && NE.int(t.stack[key]) === 1) {
            parents[pair[1]] = parents.hasOwnProperty(pair[1]) ? null : pair[0];
        }
    }
    // The link walk (speed and duplex) carries no status columns; only a walk that asked for them can lack them.
    var statusWalked = NE.has(walk, NE.IF.admin) || NE.has(walk, NE.IF.oper);
    var rows = [], indexes = [];
    for (key in uids) {
        if (uids.hasOwnProperty(key) && /^[0-9]+$/.test(key)) { indexes.push(parseInt(key, 10)); }
    }
    indexes.sort(function (a, b) { return a - b; });
    for (var i = 0; i < indexes.length; i++) {
        var k = String(indexes[i]), uid = uids[k];
        if (uid === null) { continue; }
        var admin = NE.int(t.admin[k] || null), oper = NE.int(t.oper[k] || null);
        var type = NE.int(t.type[k] || null);
        if (!t.descr[k] || statusWalked && (!IF_ADMIN[admin] || !IF_OPER[oper])) {
            NE.warning(env, 'missing_interface_fields', 'An interface lacks ifDescr, ifAdminStatus or ifOperStatus; those fields are unknown.');
        }
        var high = NE.int(t.highSpeed[k] || null), speed = NE.int(t.speed[k] || null), bps = null;
        if (high !== null && high > 0) { bps = high * 1000000; }
        else if (speed !== null && speed > 0 && speed < 4294967295) { bps = speed; }
        var connector = NE.int(t.connector[k] || null), physical = null;
        if (connector === 1) { physical = true; }
        else if (connector === 2) { physical = false; }
        else if (type === 6) { physical = true; }
        else if (type !== null && IF_LOGICAL_TYPES[type]) { physical = false; }
        var duplex = NE.int(t.duplex[k] || null);
        var lastChange = null, ticks = NE.int(t.lastChange[k] || null);
        if (ticks !== null && ticks > 0 && uptime !== null && ticks <= uptime) {
            lastChange = new Date(observed - (uptime - ticks) * 10).toISOString();
        }
        var parent = parents[k] ? uids[parents[k]] || null : null;
        rows.push({
            uid: uid, if_index: indexes[i],
            name: NE.text(t.name[k] || null), description: NE.text(t.descr[k] || null),
            alias: NE.text(t.alias[k] || null), type: type, physical: physical,
            admin_status: IF_ADMIN[admin] || null, oper_status: IF_OPER[oper] || null,
            speed_bps: bps, duplex: duplex === 2 ? 'half' : (duplex === 3 ? 'full' : null),
            mtu: NE.int(t.mtu[k] || null), mac_address: NE.mac(t.mac[k] || null),
            last_change: lastChange, stack_parent_uid: parent,
            member: positions[k] ? positions[k].member : null, slot: positions[k] ? positions[k].slot : null,
            port: positions[k] ? positions[k].port : null
        });
    }
    var expected = NE.int(NE.scalar(walk, NE.IF.number));
    if (expected !== null && expected !== indexes.length) {
        NE.warning(env, 'interface_count_mismatch', 'ifNumber does not match the number of interface rows walked.');
    }
    // Skipping a few bad rows keeps the snapshot current; losing every row means the walk itself is unusable.
    if (!rows.length && (indexes.length || expected > 0)) {
        NE.error(env, 'identity_ambiguous', 'No interface in the walk could be identified by a unique name.');
    }
    if (!indexes.length && expected === null) {
        throw {unsupported: 'The agent returned no IF-MIB interface table.'};
    }
    return rows;
}
