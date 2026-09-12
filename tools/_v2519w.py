import io

p = 'tools/_verify25.mjs'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

once("press the six dots, no hold), (4) the plate is a")
t = t.replace("press the six dots, no hold), (4) the plate is a",
    "hold the row's CENTRE ~400ms (19w, grip gone), drag, release), (4) the plate is a")

once("await page.waitForSelector('.wlp-grip', { timeout: 10000 });\n")
t = t.replace("await page.waitForSelector('.wlp-grip', { timeout: 10000 });\n", "")
t = t.replace("await page.waitForSelector('.wlp-row', { timeout: 30000 });",
    "await page.waitForSelector('.wlp-row', { timeout: 30000 });\nok('grip icon is gone', await page.evaluate(() => !document.querySelector('.wlp-grip')));")

old = """const rowHit = await page.evaluate(() => {
  const grips = [...document.querySelectorAll('.wlp-grip')];
  const g = grips[grips.length - 1].getBoundingClientRect(); /* drag the LAST row's grip upward */
  return { x: g.x + g.width / 2, y: g.y + g.height / 2, h: g.height };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(80);"""
once(old)
t = t.replace(old, """const rowHit = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  const g = rows[rows.length - 1].getBoundingClientRect(); /* drag the LAST row by its CENTRE */
  return { x: g.x + g.width / 2, y: g.y + g.height / 2, h: g.height };
});
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rowHit.x, y: rowHit.y }] });
await page.waitForTimeout(450); /* the hold: past the 250ms arm, finger still */""")

old = """await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(1500);
const after"""
once(old)
t = t.replace(old, """const midDrag = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.wlp-row')];
  return rows[rows.length - 1].classList.contains('dragging') || rows.some((r) => r.style.transform !== '');
});
ok('drag: row lifted mid-hold-drag', midDrag);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(1500);
const after""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('verify25 19w ok')
