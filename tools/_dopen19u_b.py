import io

p = 'web/app.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 19u part 2: dOpen's tag docks at the price axis, centred on its line (new unconditional
# migration - mrkTagsReset stored 'Default' literally on every device, so a settings-exo
# default would never reach it; the lesson, twice learned).
old = """    localStorage.setItem('orderflow.migrated.mrkColumn', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }
"""
once(old)
t = t.replace(old, old + """
/* One-shot migration: THE DAILY OPEN'S TAG GOES TO THE SCALE (owner: "the price label of the
 * dOpen marker ... it should be in the right side price axis", sitting mangled and un-centred
 * on the candles). The daily open is the one level a session trader reads against all day, and
 * its tag rode the same mid-chart column as every other level's - a plate parked on the price
 * action. Its own seat, per level: docked at the RIGHT end, centred ON the line - at the axis,
 * hard against the scale, the same seat the reference gives the level you trade against. Total,
 * not conditional (the mrkTagsReset reset wrote 'Default' literally onto every install, so a
 * settings-file default could never reach them); the Markers page grid still rules afterwards. */
try {
  if (!localStorage.getItem('orderflow.migrated.mrkDOpenRight')) {
    setV(S.settings, 'mrkDay.openLabelPos', 'Right on');
    setV(S.settings, 'mrkDay.openPricePos', 'Right on');
    localStorage.setItem('orderflow.migrated.mrkDOpenRight', '1');
    saveSettings(S.settings);
  }
} catch { /* private mode: the default simply stays */ }
""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('dopen dock migration ok, chars:', len(t))
