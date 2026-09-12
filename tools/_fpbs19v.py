import io

p = 'web/lib/panes.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# FPBS rows print FULL numbers or nothing - the short-number path is gone entirely (owner's
# ruling covers the abbreviated forms too: "either do full numbers or no numbers").
old = "const shortNums = row.shortNumbers !== false;"
once(old)
t = t.replace(old, "/* row.shortNumbers is retired here: the ruling is full numbers or none at all */")

old = "          (v) => (row.pct && mx ? `${Math.round((Math.abs(v) / mx) * 100)}%` : shortNums ? short(v) : full(v, 0)),"
once(old)
t = t.replace(old, "          (v) => (row.pct && mx ? `${Math.round((Math.abs(v) / mx) * 100)}%` : full(v, 0)),")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('fpbs full-or-nothing ok')
