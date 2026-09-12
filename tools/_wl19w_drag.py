import io

p = 'web/lib/watchlist-view.js'
t = io.open(p, encoding='utf-8').read()

def once(s, n=1):
    global t
    assert t.count(s) == n, ('count', s[:70], t.count(s))

# 3. wireDrag comment header
old = """  /* DRAG TO ORDER IS BACK ON THE GRIP (owner's 19p ask: the old drag was smoother than the
     400ms hold). The grip is the only drag surface, so scrolling the list, tapping a row and
     swiping it never fight the reorder: a press on the dots lifts the row AT ONCE and the rows
     between step aside; on release the order is written into the favourites - the pair wheel
     reads the same list. touch-action:none on the grip keeps Chrome's scroll machine from
     claiming the touch, so pointermove keeps feeding the drag with no veto needed. */"""
once(old)
t = t.replace(old, """  /* DRAG FROM ANYWHERE (owner's ask, replacing the grip: he had to aim at the right edge to
     move a row). A press that HOLDS about a quarter second arms the reorder - the row lifts
     with a tick - and from then the finger carries it 1:1 while the rows between step aside;
     on release the order is written into the favourites, the pair wheel's own list. Everything
     quicker keeps its old meaning: move before the hold lands = a scroll or a swipe, lift
     without moving = a tap. The armed drag claims the gesture with a non-passive touchmove
     preventDefault (the row itself stays touch-action:pan-y for everything else), and the
     click a lift would fire is swallowed, so finishing a drag never opens the pair. */""")

# 4. wireDrag body
old = """  const wireDrag = (row, grip) => {
    let rows = null, from = 0, to = 0, sy = 0, active = false;
    grip.addEventListener('pointerdown', (e) => {
      if (!state || state.dead) return;
      e.preventDefault();
      e.stopPropagation();
      try { grip.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      rows = [...body.querySelectorAll('.wlp-row')].map((n, i) => ({ n, i, h: n.getBoundingClientRect().height }));
      from = rows.findIndex((r) => r.n === row);
      to = from;
      sy = e.clientY;
      active = true;
      row.classList.add('dragging');
      pulse(12);
    });
    grip.addEventListener('pointermove', (e) => {
      if (!active) return;"""
once(old)
t = t.replace(old, """  const wireDrag = (row) => {
    let rows = null, from = 0, to = 0, sy = 0, active = false, armed = false, holdT = null;
    const clearHold = () => { if (holdT != null) { clearTimeout(holdT); holdT = null; } };
    row.addEventListener('pointerdown', (e) => {
      if (!state || state.dead) return;
      sy = e.clientY;
      rows = [...body.querySelectorAll('.wlp-row')].map((n, i) => ({ n, i, h: n.getBoundingClientRect().height }));
      from = rows.findIndex((r) => r.n === row);
      to = from;
      active = false;
      armed = false;
      clearHold();
      holdT = setTimeout(() => {
        holdT = null;
        if (!rows || active) return;
        active = true;
        armed = true;
        try { row.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
        if (swiped === row) { shutSwipe(row); swiped = null; }
        row.classList.add('dragging');
        pulse(12);
      }, 250);
    });
    row.addEventListener('pointermove', (e) => {
      if (!active) {
        /* Movement before the hold lands belongs to the scroll or the swipe - stand down. */
        if (holdT != null && Math.abs(e.clientY - sy) > 8) clearHold();
        return;
      }""")

old = """    const commit = (e) => {
      if (!active) return;
      active = false;
      try { grip.releasePointerCapture(e.pointerId); } catch { /* already gone */ }
      const h = rows[from].h;
      row.style.transform = to === from ? '' : `translateY(${(to - from) * h}px)`;
      setTimeout(() => {
        row.classList.remove('dragging');
        row.style.transform = '';
        for (const r of rows) r.n.style.transform = '';
        if (to !== from) phoneReorder(from, to);
      }, 120);
    };
    grip.addEventListener('pointerup', commit);
    grip.addEventListener('pointercancel', commit);
  };"""
once(old)
t = t.replace(old, """    /* pan-y gives the row its everyday scroll; once the hold has armed the drag, it is ours. */
    row.addEventListener('touchmove', (e) => { if (active) e.preventDefault(); }, { passive: false });
    const commit = (e) => {
      clearHold();
      if (!active) return;
      active = false;
      try { row.releasePointerCapture(e.pointerId); } catch { /* already gone */ }
      const h = rows[from].h;
      row.style.transform = to === from ? '' : `translateY(${(to - from) * h}px)`;
      setTimeout(() => {
        row.classList.remove('dragging');
        row.style.transform = '';
        for (const r of rows) r.n.style.transform = '';
        if (to !== from) phoneReorder(from, to);
        setTimeout(() => { armed = false; }, 60);
      }, 120);
    };
    row.addEventListener('pointerup', commit);
    row.addEventListener('pointercancel', commit);
    /* The lift of a finished drag must not trade the pair - a plain tap never arms, so it
       passes untouched. */
    row.addEventListener('click', (e) => { if (armed) { e.preventDefault(); e.stopPropagation(); } }, true);
  };""")

old = """      attachSwipe(b, inner);
      wireDrag(b, grip);"""
once(old)
t = t.replace(old, """      attachSwipe(b, inner);
      wireDrag(b);""")

io.open(p, 'w', encoding='utf-8', newline='').write(t)
print('watchlist-view.js 19w ok, chars:', len(t))
