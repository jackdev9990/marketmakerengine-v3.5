import io, sys

P = '/opt/liquiditycharts/src/server/logos.ts'
t = io.open(P, encoding='utf-8').read()

def sub(old, new):
    global t
    if old not in t:
        print('MISS:', old[:70])
        sys.exit(1)
    t = t.replace(old, new, 1)

# 1. The venue's namespaced mark under the bare name the row asks for.
sub("""  missing.add(base);
  return false;
}""", """  /* THE VENUE'S NAMESPACED MARK, UNDER THE BARE NAME THE ROW ASKS FOR.
   *
   * Commodities, equities, indexes and FX on the HIP-3 dexes are drawn by the venue as
   * `xyz:GOLD`, `xyz:COPPER`, `xyz:NATGAS` - and a picker row asks for the bare base, which
   * neither source answers: a coin index has no ticker for a barrel of oil, and the venue's
   * own bare-name path self-rejects (`GOLD.svg` is its app shell). One last try under the
   * venue's own namespace, filed under the name the list asked for. The source still decides:
   * a name the venue does not draw comes back as HTML and self-rejects, exactly as above. */
  if (!dex) {
    const ns = await grab(`https://app.hyperliquid.xyz/coins/${encodeURIComponent(`xyz:${coin}`)}.svg`);
    if (ns && kindOf(ns)?.ext === 'svg') {
      writeArt(base, ns, 'svg');
      mem.set(base, { bytes: ns, type: 'image/svg+xml' });
      return true;
    }
  }
  missing.add(base);
  return false;
}""")

# 2. The rule changed, so the cache is wrong - re-fetch everything under it.
sub('const GENERATION = 2;', 'const GENERATION = 3;')

# 3. The boot warm covered 400 assets; the phone picker now shows the top 800.
sub('if (bases.length >= 400) break;', 'if (bases.length >= 800) break;')

io.open(P, 'w', encoding='utf-8', newline='').write(t)
print('logos.ts patched: xyz fallback + generation 3 + warm 800')
