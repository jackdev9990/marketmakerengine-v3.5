# -*- coding: utf-8 -*-
"""Repair double-encoded UTF-8 (mojibake) runs. Only a run whose cp1252 or latin-1
re-encode round-trips into valid UTF-8 is touched; everything else is left alone."""
import io, re, sys

sys.stdout.reconfigure(encoding='utf-8')

FILES = [
    r'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\web\shell.js',
    r'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\web\tools.js',
    r'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\web\windows.css',
]
pat = re.compile(r'[^\x00-\x7f]{2,}')

def repair_once(t):
    n = 0
    def fix(m):
        nonlocal n
        s = m.group(0)
        for enc in ('cp1252', 'latin-1'):
            try:
                fixed = s.encode(enc).decode('utf-8')
            except (UnicodeEncodeError, UnicodeDecodeError):
                continue
            n += 1
            return fixed
        return s
    return pat.sub(fix, t), n

for p in FILES:
    t = io.open(p, encoding='utf-8', newline='').read()
    total = 0
    for _ in range(4):  # some runs are doubly mojibaked; repeat until stable
        t, n = repair_once(t)
        if not n:
            break
        total += n
    io.open(p, 'w', encoding='utf-8', newline='').write(t)
    print(p.split('\\')[-1], 'repaired runs:', total)
