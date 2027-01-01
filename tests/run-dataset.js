// Regression gate for the synthetic dataset in tests/dataset/.
// Run: node tests/run-dataset.js   (exit code 1 on regression)
const fs = require('fs'), path = require('path');
const EXT = path.join(__dirname, '..', 'extension', 'firefox');
global.nlp = require(path.join(EXT, 'lib', 'compromise.js'));
const R = require(path.join(EXT, 'src', 'redactor.js'));
const D = path.join(__dirname, 'dataset');
const L = fs.readFileSync(path.join(D, 'dataset.txt'), 'utf8').split('\n');
const pats = JSON.parse(fs.readFileSync(path.join(D, 'patterns.json'), 'utf8')).customPatterns;
const rng = (s) => s.split(',').flatMap((p) => { const [a, b = a] = p.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });
// Line numbers of sensitive values, and of negative-control lines that must stay unchanged.
const POS = rng('14-16,20-28,33-36,41-50,54-67,71-79,83-94,98-112,117-123,129-138,143-152,156-159,163-170,174-182,186-189,193-199,223-228,236-247');
const NEG = rng('17,30,38,51,68,80,95,113,125,139,153,160,171,183,190,200,262-269,280');
// Regression floor: measured on the current build. Raise it when detection improves; never lower it.
const FLOOR = { defaultFull: 55, withPatternsFull: 142, maxFalsePositiveLines: 5 };
let failed = false;
const linter = pats.filter((p) => !R.lintPatternSource(p.pattern).safe).map((p) => p.label);
console.log('custom patterns rejected by linter:', linter.length ? linter.join('; ') : 'none');

function score(opt) {
  let full = 0, part = 0, miss = 0; const fp = [];
  for (const n of POS) {
    const l = L[n - 1];
    const m = l.match(/^[^:=#]*(?::|=|#)\s*(.*)$/);
    const v = m && !/^https?$/.test(l.split(':')[0]) ? m[1] : l;
    const res = R.redact(l, opt);
    const s = l.indexOf(v), e = s + v.trimEnd().length;
    let cov = 0, tot = 0;
    for (let i = s; i < e; i++) { if (!/[\p{L}\p{N}]/u.test(l[i])) continue; tot++; if (res.matches.some((x) => i >= x.start && i < x.end)) cov++; }
    if (tot && cov === tot) full++; else if (cov) part++; else miss++;
  }
  for (const n of NEG) if (R.redact(L[n - 1], opt).matches.length) fp.push(n);
  return { full, part, miss, falsePositiveLines: fp.length, fp };
}

const d = score({ enabledTypes: { ipv4: false, ipv6: false, mac: false } });
const p = score({ enabledTypes: { ipv4: true, ipv6: true, mac: true }, customPatterns: pats });
console.log('default settings:', JSON.stringify(d));
console.log('with dataset patterns:', JSON.stringify(p));
if (d.full < FLOOR.defaultFull) { failed = true; console.log('REGRESSION default full', d.full, '<', FLOOR.defaultFull); }
if (p.full < FLOOR.withPatternsFull) { failed = true; console.log('REGRESSION with patterns full', p.full, '<', FLOOR.withPatternsFull); }
if (p.falsePositiveLines > FLOOR.maxFalsePositiveLines) { failed = true; console.log('REGRESSION false positives', p.falsePositiveLines); }
// Safety checks that must hold.
const mustReject = ['(a|a)*$', '((a+))+$', '(\\w+\\s?)*$'];
const mustAccept = ['(?:\\d[ -]?){12,18}', '(?:\\s+[A-Z][A-Z\'-]*){1,4}'];
for (const s of mustReject) if (R.lintPatternSource(s).safe) { failed = true; console.log('LINTER MISSED', s); }
for (const s of mustAccept) if (!R.lintPatternSource(s).safe) { failed = true; console.log('LINTER TOO STRICT', s); }
console.log(failed ? 'FAIL' : 'PASS');
process.exit(failed ? 1 : 0);
