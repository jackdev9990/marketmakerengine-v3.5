import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# period wheel: instant step-down when the wheel opens (the 250ms poll alone flashes the drum)
old = """    onSettle: (label) => { if (label !== cfg('chart.timeframe')) applyTf(label); },
  });"""
once(old)
t = t.replace(old, """    onSettle: (label) => { if (label !== cfg('chart.timeframe')) applyTf(label); },
  });
  restDrumsSync();   /* the rest drums step down the moment the wheel is up */""")

# tick wheel: same
old = """      rememberTickMult();
    },
  });"""
once(old)
t = t.replace(old, """      rememberTickMult();
    },
  });
  restDrumsSync();   /* the rest drums step down the moment the wheel is up */""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('instant step-down restored ok')
