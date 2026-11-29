// Cisco Catalyst (IOS and IOS XE) -> canonical "hardware" rows: the CISCO-ENVMON-MIB temperature sensors, fans and
// power supplies (envmon.js), plus one CPU row (CISCO-PROCESS-MIB) and one memory row.
//
// The schema holds one CPU and one memory row per device:
// - Classic IOS reports one cpmCPUTotalTable row for the whole stack (cpmCPUTotalPhysicalIndex 0).
// - IOS XE reports one row per stack member or supervisor. The active member's row is reported: the one whose
//   cpmCPUTotalPhysicalIndex is the chassis that CISCO-STACKWISE-MIB cswSwitchRole calls master(1). Modular chassis
//   and StackWise Virtual pairs point the row at a CPU entity inside the chassis instead, which this walk cannot
//   place without the whole ENTITY containment tree; there the lowest-indexed row is reported, with a warning.
// Memory comes from the same CPU row where the agent fills its memory columns (IOS XE: the platform's RAM,
// cpmCPUMemoryHCUsed/HCFree in kilobytes), otherwise from the processor pool (CISCO-MEMORY-POOL-MIB
// ciscoMemoryPoolTable, type processor(1), in bytes): the IOSd heap, which is all classic IOS reports.

var CAT = {
    CPU: '1.3.6.1.4.1.9.9.109.1.1.1.1',     // cpmCPUTotalEntry
    POOL: '1.3.6.1.4.1.9.9.48.1.1.1',       // ciscoMemoryPoolEntry
    ROLE: '1.3.6.1.4.1.9.9.500.1.2.1.1.3'   // cswSwitchRole, indexed by the member's chassis entPhysicalIndex
};

// The cpmCPUTotalIndex of the row to report, or null when there is none.
CAT.cpuIndex = function (walk, env, indexes, physical) {
    if (indexes.length <= 1) { return indexes.length ? indexes[0] : null; }
    var roles = NE.table(walk, CAT.ROLE), master = null, k;
    for (k in roles) {
        if (roles.hasOwnProperty(k) && NE.int(roles[k]) === 1 && /^[0-9]+$/.test(k)) { master = k; break; }
    }
    for (var i = 0; master !== null && i < indexes.length; i++) {
        if (String(NE.int(physical[String(indexes[i])] || null)) === master) { return indexes[i]; }
    }
    NE.warning(env, 'cpu_member_unresolved', 'Several CPUs report and none is the active stack member\'s chassis; '
        + 'the lowest-indexed one is reported.');
    return indexes[0];
};

CAT.memoryRow = function (used, free, kilobytes) {
    var unit = kilobytes ? 1024 : 1, total = used + free;
    return {kind: 'memory', uid: 'memory', unit: null, name: 'Memory', state: null, raw_state: null,
            total_bytes: total * unit, free_bytes: free * unit, util_pct: Math.round(used * 1000 / total) / 10};
};

function normaliseCatalystHardware(walk, env) {
    var col = function (base, n) { return NE.table(walk, base + '.' + n); };
    // cpmCPUTotal5secRev/1minRev/5minRev (6-8) replace the deprecated 5sec/1min/5min (3-5); either may be all an
    // older agent has.
    var physical = col(CAT.CPU, 2), five = col(CAT.CPU, 8), oldFive = col(CAT.CPU, 5);
    var one = col(CAT.CPU, 7), oldOne = col(CAT.CPU, 4), sec = col(CAT.CPU, 6), oldSec = col(CAT.CPU, 3);
    var poolUsed = col(CAT.POOL, 5), poolFree = col(CAT.POOL, 6), poolValid = col(CAT.POOL, 4);
    var envmon = ENVMON.present(walk);
    var cpuRows = Object.keys(five).length ? five : oldFive;
    if (!envmon && !Object.keys(cpuRows).length && !Object.keys(poolUsed).length) {
        throw {unsupported: 'The agent returned no CISCO-ENVMON-MIB, CISCO-PROCESS-MIB or CISCO-MEMORY-POOL-MIB tables.'};
    }
    var rows = envmon ? ENVMON.rows(walk) : [], k, indexes = [];
    for (k in cpuRows) {
        if (cpuRows.hasOwnProperty(k) && /^[0-9]+$/.test(k)) { indexes.push(parseInt(k, 10)); }
    }
    indexes.sort(function (a, b) { return a - b; });
    var chosen = CAT.cpuIndex(walk, env, indexes, physical), key = String(chosen), memory = null;
    if (chosen !== null) {
        rows.push(HW.cpuRow({util_5s_pct: HW.percent(sec[key] || oldSec[key] || null),
                             util_1m_pct: HW.percent(one[key] || oldOne[key] || null),
                             util_5m_pct: HW.percent(five[key] || oldFive[key] || null)}));
        // cpmCPUMemoryHCUsed/HCFree (17, 19) are the 64-bit forms of cpmCPUMemoryUsed/Free (12, 13); all kilobytes.
        var used = NE.int(col(CAT.CPU, 17)[key] || col(CAT.CPU, 12)[key] || null);
        var free = NE.int(col(CAT.CPU, 19)[key] || col(CAT.CPU, 13)[key] || null);
        if (used !== null && free !== null && used >= 0 && free >= 0 && used + free > 0) {
            memory = CAT.memoryRow(used, free, true);
        }
    }
    if (memory === null && poolUsed['1']) {
        // ciscoMemoryPoolValid false(2) means the pool's counters are not to be trusted.
        var pUsed = NE.int(poolUsed['1']), pFree = NE.int(poolFree['1'] || null);
        if (NE.int(poolValid['1'] || null) !== 2 && pUsed !== null && pFree !== null && pUsed >= 0 && pFree >= 0
                && pUsed + pFree > 0) {
            memory = CAT.memoryRow(pUsed, pFree, false);
        }
    }
    if (memory !== null) { rows.push(memory); }
    else if (chosen !== null || Object.keys(poolUsed).length) {
        NE.warning(env, 'memory_unreadable', 'The memory counters are missing or inconsistent.');
    }
    return HW.sortRows(rows);
}
