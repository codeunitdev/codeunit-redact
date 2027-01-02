"""Writes your links into the docs, website and extension zips. Fill links.json first. Empty values are left as is."""
import json, pathlib, re, zipfile
root = pathlib.Path(__file__).resolve().parent.parent
links = json.loads((root / 'tools/links.json').read_text())
for f in root.rglob('*'):
    if f.suffix in ('.md', '.html') and 'extension' not in f.parts:
        t = f.read_text()
        for k, v in links.items():
            if v:
                t = t.replace(f'[{k}]', v)
        f.write_text(t)
for browser in ('chrome', 'firefox'):
    d = root / 'extension' / browser
    cfg = d / 'config.js'
    t = cfg.read_text()
    for key, name in (('donateUrl', 'DONATE_URL'), ('courseUrl', 'COURSE_URL')):
        if links[name]:
            t = re.sub(rf"{key}: '[^']*'", lambda m: f"{key}: {json.dumps(links[name])}".replace('"', "'"), t)
    cfg.write_text(t)
    with zipfile.ZipFile(root / f'extension/codeunit-redact-3.0.1-{browser}.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted(d.rglob('*')):
            if f.is_file() and f.suffix != '.zip':
                z.write(f, f.relative_to(d))
print('Done.')
