# -*- coding: utf-8 -*-
"""Scan web files for double-encoded UTF-8 (mojibake) and report each hit."""
import io, os, re

root = r'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\web'
pat = re.compile(r'[^\x00-\x7f]+')
for dirpath, _, files in os.walk(root):
    for fn in files:
        p = os.path.join(dirpath, fn)
        try:
            t = io.open(p, encoding='utf-8').read()
        except Exception as e:
            print('SKIP', p, e)
            continue
        hits = []
        for m in pat.finditer(t):
            s = m.group(0)
            line = t.count('\n', 0, m.start()) + 1
            hits.append((line, s))
        if hits:
            print(os.path.relpath(p, root))
            for line, s in hits[:12]:
                print('  line', line, repr(s))
            if len(hits) > 12:
                print('  ...', len(hits), 'non-ascii runs total')
