#!/usr/bin/env python3
"""Prepend the 19t entry to NEXT-SESSION.md under the title line."""
import io

p = '/opt/liquiditycharts/NEXT-SESSION.md'
t = io.open(p, encoding='utf-8').read()
entry = io.open('/tmp/next19t.md', encoding='utf-8').read()
lines = t.split('\n')
assert lines[0].startswith('# liquiditycharts.xyz'), lines[0]
lines[0] = '# liquiditycharts.xyz - where things stand, 2026-09-12 (scroll-born wheel closes on lift, drum follows the spin)'
out = lines[0] + '\n\n' + entry + '\n'.join(lines[1:]).lstrip('\n')
io.open(p, 'w', encoding='utf-8', newline='').write(out)
print('spliced, lines:', out.count('\n'))


