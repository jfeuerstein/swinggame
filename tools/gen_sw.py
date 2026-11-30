#!/usr/bin/env python3
"""Regenerates the precache list + version stamp inside sw.js.  Run from the repo root."""
import hashlib, os, re
ROOTS = ['index.html', 'manifest.webmanifest', 'css', 'src', 'vendor', 'assets/data', 'assets/models', 'assets/fonts', 'assets/icons', 'assets/audio/sfx']
SKIP = ('.txt', '.md', 'LICENSE')
files = []
for r in ROOTS:
    if os.path.isfile(r):
        files.append(r); continue
    for d, _, fs in os.walk(r):
        for f in sorted(fs):
            if not f.endswith(SKIP) and not f.startswith('.'):
                files.append(os.path.join(d, f).replace(os.sep, '/'))
files.sort()
h = hashlib.sha1()
for f in files:
    h.update(f.encode()); h.update(open(f, 'rb').read())
ver = h.hexdigest()[:10]
s = open('sw.js').read()
s = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%s';" % ver, s)
s = re.sub(r"const PRECACHE = \[[^\]]*\];", "const PRECACHE = [\n  './',\n" + ''.join("  './%s',\n" % f for f in files) + "];", s, flags=re.S)
open('sw.js', 'w').write(s)
print('sw.js: version', ver, len(files), 'files', round(sum(os.path.getsize(f) for f in files) / 1e6, 2), 'MB precached')
