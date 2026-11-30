#!/usr/bin/env python3
"""Stamps the build: regenerates the precache list + version inside sw.js and writes
src/version.js so the running game can show which build it is.  Run from the repo root."""
import hashlib, os, re
ROOTS = ['index.html', 'manifest.webmanifest', 'css', 'src', 'vendor', 'assets/data', 'assets/models', 'assets/fonts', 'assets/icons', 'assets/audio/sfx', 'assets/audio/music']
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
    if f == 'src/version.js':
        continue                      # the stamp itself is not part of what it identifies
    h.update(f.encode()); h.update(open(f, 'rb').read())
# the worker's own logic is part of the build too (minus the parts this script writes into it)
h.update(re.sub(r"const (VERSION = '[^']*'|PRECACHE = \{[^}]*\});", '', open('sw.js').read(), flags=re.S).encode())
ver = h.hexdigest()[:8]
open('src/version.js', 'w').write("// Written by tools/gen_sw.py.  Identifies the build that is running.\nexport const BUILD = '%s';\n" % ver)
if 'src/version.js' not in files:
    files.append('src/version.js'); files.sort()
# every file with a hash of its contents: a new build copies unchanged files over from the old cache
# instead of downloading them again, and checks what it does download against the hash
def digest(f):
    return hashlib.sha1(open(f, 'rb').read()).hexdigest()[:12]
s = open('sw.js').read()
s = re.sub(r"const VERSION = '[^']*';", "const VERSION = '%s';" % ver, s)
entries = ''.join("  './%s': '%s',\n" % (f, digest(f)) for f in files)
s = re.sub(r"const PRECACHE = \{[^}]*\};", "const PRECACHE = {\n" + entries + "};", s, flags=re.S)
open('sw.js', 'w').write(s)
print('build', ver, '-', len(files), 'files,', round(sum(os.path.getsize(f) for f in files) / 1e6, 2), 'MB precached')
