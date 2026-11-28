// IEEE8023-LAG-MIB + IF-MIB ifStackTable walk -> canonical "lag" rows.
// LACP aggregators come from dot3adAgg tables. An ifType 161 interface that
// has active ifStack members but no LACP rows is a static bundle; one with no
// members at all stays "unknown". An LACP aggregator with no attached ports
// falls back to its ifStack members, so an idle LACP bundle still lists them.
//
// opts (all optional), for vendors whose bundles the standard tables do not show:
//   aggregateTypes: ifTypes that can be an aggregate (default [161], ieee8023adLag). A type other than 161 counts
//     only for an interface whose active ifStack lower layers are all Ethernet ports, so a virtual interface that
//     stacks on nothing, or on other virtual interfaces (Cisco StackPort over StackSub), is never a bundle. Cisco
//     port-channels are propVirtual(53).
//   pagp: also read CISCO-PAGP-MIB pagpEtherChannelTable, indexed by member ifIndex: pagpGroupIfIndex names the
//     bundle a port belongs to (PAgP and static "on" bundles alike) and pagpEthcOperationMode says which.

var LAG = {
    actor: '1.2.840.10006.300.43.1.1.1.1.4',
    individual: '1.2.840.10006.300.43.1.1.1.1.5',
    partner: '1.2.840.10006.300.43.1.1.1.1.8',
    selected: '1.2.840.10006.300.43.1.2.1.1.12',
    attached: '1.2.840.10006.300.43.1.2.1.1.13',
    partnerPort: '1.2.840.10006.300.43.1.2.1.1.17',
    actorState: '1.2.840.10006.300.43.1.2.1.1.21',
    pagpMode: '1.3.6.1.4.1.9.9.98.1.1.1.1.1',
    pagpGroup: '1.3.6.1.4.1.9.9.98.1.1.1.1.8'
};
var IF_OPER_LAG = {1: 'up', 2: 'down', 3: 'testing', 4: 'unknown', 5: 'dormant', 6: 'not_present', 7: 'lower_layer_down'};
// ethernetCsmacd(6), iso88023Csmacd(7), fastEther(62), fastEtherFX(69), gigabitEthernet(117).
var LAG_ETHERNET = {6: true, 7: true, 62: true, 69: true, 117: true};
// pagpEthcOperationMode: off(1), manual(2) = a static "on" bundle, pagpOn(3).
var LAG_PAGP_MODE = {2: 'static', 3: 'pagp'};

function lagMode(source, partner, memberCount, pagpModes) {
    if (source === 'lacp') { return partner !== null && partner !== '00:00:00:00:00:00' ? 'lacp' : 'unknown'; }
    if (source === 'unknown') { return memberCount ? 'static' : 'unknown'; }
    // A bundle found through ifStack or PAgP: static or PAgP only when every member's PAgP mode says so.
    var mode = null;
    for (var i = 0; i < pagpModes.length; i++) {
        var m = LAG_PAGP_MODE[pagpModes[i]] || 'unknown';
        if (mode !== null && m !== mode) { return 'unknown'; }
        mode = m;
    }
    return memberCount && mode !== null ? mode : 'unknown';
}

function normaliseLag(walk, env, opts) {
    opts = opts || {};
    var t = {}, key;
    for (key in LAG) {
        if (LAG.hasOwnProperty(key)) { t[key] = NE.table(walk, LAG[key]); }
    }
    var uids = NE.interfaceIndex(walk, env, true);
    var types = NE.table(walk, NE.IF.type), names = NE.table(walk, NE.IF.name);
    var descrs = NE.table(walk, NE.IF.descr), opers = NE.table(walk, NE.IF.oper);
    var stack = NE.table(walk, NE.IF.stack);
    var hasLacp = NE.has(walk, '1.2.840.10006.300.43.1.1.1.1') || NE.has(walk, '1.2.840.10006.300.43.1.2.1.1');
    var hasPagp = opts.pagp === true && NE.has(walk, LAG.pagpGroup);
    var kinds = {}, i, k;
    var aggregateTypes = opts.aggregateTypes || [161];
    for (i = 0; i < aggregateTypes.length; i++) { kinds[aggregateTypes[i]] = true; }
    // Active ifStack lower layers of every interface (0 is "nothing below").
    var lower = {};
    for (k in stack) {
        if (!stack.hasOwnProperty(k)) { continue; }
        var pair = k.split('.');
        if (pair.length === 2 && pair[0] !== '0' && pair[1] !== '0' && NE.int(stack[k]) === 1) {
            (lower[pair[0]] = lower[pair[0]] || []).push(pair[1]);
        }
    }
    var ethernetBelow = function (ifIndex) {
        var below = lower[ifIndex] || [];
        for (var j = 0; j < below.length; j++) {
            if (!LAG_ETHERNET[NE.int(types[below[j]] || null)]) { return false; }
        }
        return below.length > 0;
    };
    var aggs = {};
    for (k in t.actor) { if (t.actor.hasOwnProperty(k)) { aggs[k] = 'lacp'; } }
    for (k in types) {
        if (!types.hasOwnProperty(k) || aggs[k]) { continue; }
        var type = NE.int(types[k]);
        if (type === 161 && kinds[161]) { aggs[k] = 'unknown'; }
        else if (type !== 161 && kinds[type] && ethernetBelow(k)) { aggs[k] = 'stack'; }
    }
    // Members: LACP attachment first, then PAgP groups, otherwise active ifStack children.
    // A port attached to its own ifIndex is an individual port: RADLAN agents (Cisco
    // Small Business, Dell X-Series) report every unbundled port that way, and 0 means
    // the same thing elsewhere. Neither is a bundle membership.
    var members = {}, pagpModes = {};
    for (k in t.attached) {
        if (!t.attached.hasOwnProperty(k)) { continue; }
        var agg = String(NE.int(t.attached[k]));
        if (agg === '0' || agg === k) { continue; }
        if (!aggs[agg]) {
            NE.error(env, 'lag_aggregator_unresolved', 'A LAG member references an aggregator that was not walked.');
            continue;
        }
        (members[agg] = members[agg] || []).push(k);
    }
    if (hasPagp) {
        var grouped = {};
        for (k in t.pagpGroup) {
            if (!t.pagpGroup.hasOwnProperty(k) || !/^[0-9]+$/.test(k)) { continue; }
            var group = String(NE.int(t.pagpGroup[k]));
            if (group === '0' || group === 'null' || group === k) { continue; }
            if (!uids.hasOwnProperty(group)) {
                NE.error(env, 'lag_aggregator_unresolved', 'A LAG member references an aggregator that was not walked.');
                continue;
            }
            if (!aggs[group]) { aggs[group] = 'pagp'; }
            (grouped[group] = grouped[group] || []).push(k);
            (pagpModes[group] = pagpModes[group] || []).push(NE.int(t.pagpMode[k] || null));
        }
        for (k in grouped) {
            if (grouped.hasOwnProperty(k) && !members[k]) { members[k] = grouped[k]; }
        }
    }
    for (k in aggs) {
        if (aggs.hasOwnProperty(k) && !members[k] && lower[k]) { members[k] = lower[k].slice(); }
    }
    if (!hasLacp && !Object.keys(aggs).length) {
        if (!NE.has(walk, NE.IF.type)) { throw {unsupported: 'The agent returned neither LAG nor interface type tables.'}; }
        return [];
    }
    var list = Object.keys(aggs).map(function (x) { return parseInt(x, 10); }).sort(function (a, b) { return a - b; });
    var rows = [];
    for (i = 0; i < list.length; i++) {
        var a = String(list[i]), uid = uids[a] || null;
        if (uid === null) {
            NE.error(env, 'lag_interface_unresolved', 'An aggregator does not resolve to an IF-MIB interface.');
            continue;
        }
        var detail = [], memberUids = [];
        var mem = (members[a] || []).slice().sort(function (x, y) { return parseInt(x, 10) - parseInt(y, 10); });
        for (var j = 0; j < mem.length; j++) {
            var m = mem[j], muid = uids[m] || null;
            if (muid === null) {
                NE.error(env, 'lag_member_unresolved', 'A LAG member does not resolve to an IF-MIB interface.');
                continue;
            }
            var bits = t.actorState[m] ? NE.bitsSet(NE.bytes(t.actorState[m])) : null;
            var selected = t.selected[m] ? NE.int(t.selected[m]) === list[i] : null;
            memberUids.push(muid);
            detail.push({uid: muid, selected: selected,
                         collecting: bits === null ? null : bits.indexOf(4) >= 0,
                         distributing: bits === null ? null : bits.indexOf(5) >= 0,
                         lacp_active: bits === null ? null : bits.indexOf(0) >= 0,
                         partner_port: NE.int(t.partnerPort[m] || null)});
        }
        var partner = NE.mac(t.partner[a] || null);
        rows.push({
            uid: uid, name: NE.text(names[a] || descrs[a] || null), if_index: list[i],
            member_interface_uids: memberUids, members: detail,
            mode: lagMode(aggs[a], partner, memberUids.length, pagpModes[a] || []),
            oper_status: IF_OPER_LAG[NE.int(opers[a] || null)] || null,
            actor_system_id: NE.mac(t.actor[a] || null),
            partner_system_id: partner === '00:00:00:00:00:00' ? null : partner
        });
    }
    return rows;
}
