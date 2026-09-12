#!/usr/bin/env python3
"""Prepend the 19s entry to NEXT-SESSION.md under the title line."""
import io

p = '/opt/liquiditycharts/NEXT-SESSION.md'
t = io.open(p, encoding='utf-8').read()
entry = io.open('/tmp/next19s.md', encoding='utf-8').read()
lines = t.split('\n')
assert lines[0].startswith('# liquiditycharts.xyz'), lines[0]
lines[0] = '# liquiditycharts.xyz - where things stand, 2026-09-12 (rest drums back in the tab, band fill gone)'
out = lines[0] + '\n\n' + entry + '\n'.join(lines[1:]).lstrip('\n')
io.open(p, 'w', encoding='utf-8', newline='').write(out)
print('spliced, lines:', out.count('\n'))

