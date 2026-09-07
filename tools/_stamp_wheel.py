import io

t = io.open('chart.html', encoding='utf-8').read()
assert 'app.js?v=20260906s' in t
t = t.replace('app.js?v=20260906s', 'app.js?v=20260906t')
io.open('chart.html', 'w', encoding='utf-8', newline='').write(t)

a = io.open('app.js', encoding='utf-8').read()
old = "from './lib/wheel-picker.js?v=20260906s'"
assert old in a
a = a.replace(old, "from './lib/wheel-picker.js?v=20260906t'")
io.open('app.js', 'w', encoding='utf-8', newline='').write(a)
print('stamped: chart.html + import -> t')