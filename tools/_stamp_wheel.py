import io

t = io.open('chart.html', encoding='utf-8').read()
assert 'app.js?v=20260906r' in t
t = t.replace('app.js?v=20260906r', 'app.js?v=20260906s')
io.open('chart.html', 'w', encoding='utf-8', newline='').write(t)

a = io.open('app.js', encoding='utf-8').read()
old = "from './lib/wheel-picker.js?v=20260906r'"
assert old in a
a = a.replace(old, "from './lib/wheel-picker.js?v=20260906s'")
io.open('app.js', 'w', encoding='utf-8', newline='').write(a)
print('stamped: chart.html + import -> s')

