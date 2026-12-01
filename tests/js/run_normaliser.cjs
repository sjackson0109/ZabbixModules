'use strict';
// Runs a native-template normaliser exactly as Zabbix would: the composed
// preprocessing script (templates/source) receives walk[] text as `value`.
//
//   node tests/js/run_normaliser.cjs <raw_key> <file.snmprec|file.walk> [--walk-only] [--template <name>]
//
// With --template, the producer is the one that template holds, walking what it walks: its datasets.json walk
// less the template's omit_oids (templates/_common.py walking()). Without it, the first producer with that key.
//
// A .snmprec file is first rendered the way Zabbix prints walk[] output, so
// captured device walks and synthetic fixtures can be replayed directly.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'templates', 'source');

global.sha256 = (text) => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

// NE_TEST_NOW (milliseconds since the epoch) fixes the clock, so a test can replay the same device twice, a poll
// interval apart, and compare what would be stored.
if (process.env.NE_TEST_NOW) {
  const fixed = Number(process.env.NE_TEST_NOW);
  const RealDate = Date;
  global.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
}

// Network Explorer producers (run through NE.run), then Wi-Fi Explorer producers (run through WE.run).
const MANIFESTS = [[path.join(SOURCE, 'datasets.json'), 'NE.run'], [path.join(SOURCE, 'wifi', 'datasets.json'), 'WE.run']];

// The generator's membership rule (templates/_common.py belongs()).
function belongs(entry, template) {
  return entry.templates ? entry.templates.includes(template) : !(entry.exclude_templates || []).includes(template);
}

function datasetFor(rawKey, template) {
  for (const [file, runner] of MANIFESTS) {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entry = manifest.datasets.find((d) => d.raw_key === rawKey && (!template || belongs(d, template)));
    if (!entry) continue;
    const profile = template ? (manifest.templates || []).find((p) => p.template === template) : null;
    const omit = (profile && profile.omit_oids) || [];
    return { ...entry, walk: entry.walk.filter((oid) => !omit.includes(oid)), runner };
  }
  throw new Error(`unknown raw key ${rawKey}` + (template ? ` in ${template}` : ''));
}

// Same composition as templates/generate_snmp.py and templates/generate_wifi.py.
function compose(entry) {
  const read = (name) => fs.readFileSync(path.join(SOURCE, 'js', name), 'utf8');
  const scripts = entry.scripts || ['lib.js', entry.script];
  const runner = entry.runner || (entry.scripts ? 'WE.run' : 'NE.run');
  return [...scripts.map(read),
    `return JSON.stringify(${runner}('${entry.dataset}', '${entry.adapter}', value, function (w, e) { return ${entry.call}; }));`,
  ].join('\n');
}

function oidKey(oid) {
  return oid.split('.').map(Number);
}

function compareOid(a, b) {
  const x = oidKey(a), y = oidKey(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

function quote(text) {
  return '"' + text.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

// net-snmp prints 16 octets per line; Zabbix passes the wrapped text through.
function hexString(buffer) {
  const pairs = [...buffer].map((b) => b.toString(16).toUpperCase().padStart(2, '0'));
  const lines = [];
  for (let i = 0; i < pairs.length; i += 16) lines.push(pairs.slice(i, i + 16).join(' '));
  return lines.join(' \n');
}

// Mirrors checks_snmp.c: octet strings become quoted STRING values when they are
// printable ASCII, contain no NUL and are not exactly six octets long.
function renderOctets(buffer) {
  const printable = buffer.length !== 6 && [...buffer].every((b) => b >= 0x20 && b <= 0x7e);
  if (buffer.length === 0) return '""';
  return printable ? 'STRING: ' + quote(buffer.toString('latin1')) : 'Hex-STRING: ' + hexString(buffer);
}

function renderValue(tag, value) {
  switch (tag) {
    case '2': return 'INTEGER: ' + value;
    case '4': return renderOctets(Buffer.from(value, 'utf8'));
    case '4x': return renderOctets(Buffer.from(value, 'hex'));
    case '5': return '""';
    case '6': return 'OID: .' + value.replace(/^\./, '');
    case '64': return 'IpAddress: ' + value;
    // snmpsim's hex form of an IpAddress (public snmprec files use it).
    case '64x': return 'IpAddress: ' + [...Buffer.from(value, 'hex')].join('.');
    case '65': return 'Counter32: ' + value;
    case '66': return 'Gauge32: ' + value;
    // Zabbix walks with net-snmp's numeric TimeTicks option (-Ot): a bare number, no type
    // (zbx_set_snmp_bulkwalk_options sets numeric_ts in src/libs/zbxpoller/checks_snmp.c, 7.0 and 7.4).
    case '67': return value;
    case '70': return 'Counter64: ' + value;
    default: throw new Error(`unsupported snmprec tag ${tag}`);
  }
}

function walkText(snmprec, roots) {
  // A CRLF checkout must not turn the CR into part of the last value on each line.
  const rows = snmprec.split(/\r?\n/).filter(Boolean).map((line) => {
    const first = line.indexOf('|'), second = line.indexOf('|', first + 1);
    return [line.slice(0, first), line.slice(first + 1, second), line.slice(second + 1)];
  });
  const out = [];
  for (const root of roots) {
    const selected = rows.filter(([oid]) => oid === root || oid.startsWith(root + '.'))
      .sort((a, b) => compareOid(a[0], b[0]));
    for (const [oid, tag, value] of selected) out.push(`.${oid} = ${renderValue(tag, value)}`);
  }
  return out.join('\n');
}

function run(rawKey, file, template) {
  const entry = datasetFor(rawKey, template);
  const text = fs.readFileSync(file, 'utf8');
  const value = file.endsWith('.snmprec') ? walkText(text, entry.walk) : text;
  // eslint-disable-next-line no-new-func
  return { value, output: new Function('value', compose(entry))(value) };
}

module.exports = { compose, datasetFor, walkText, run };

if (require.main === module) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--template');
  const template = at >= 0 ? args.splice(at, 2)[1] : undefined;
  if (at >= 0 && !template) throw new Error('--template needs a template name');
  const [rawKey, file, flag] = args;
  const { value, output } = run(rawKey, file, template);
  process.stdout.write(flag === '--walk-only' ? value + '\n' : output + '\n');
}
