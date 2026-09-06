import io

t = io.open('chart.html', encoding='utf-8').read()
assert 'app.js?v=20260906m' in t
t = t.replace('app.js?v=20260906m', 'app.js?v=20260906n')
io.open('chart.html', 'w', encoding='utf-8', newline='').write(t)

a = io.open('app.js', encoding='utf-8').read()
old = "from './lib/wheel-picker.js?v=20260906m'"
assert old in a
a = a.replace(old, "from './lib/wheel-picker.js?v=20260906n'")
io.open('app.js', 'w', encoding='utf-8', newline='').write(a)
print('stamped: chart.html + import -> n')
