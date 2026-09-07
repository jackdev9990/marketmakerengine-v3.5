import io

t = io.open('web/chart.html', encoding='utf-8').read()
assert 'app.js?v=20260906x' in t
t = t.replace('app.js?v=20260906x', 'app.js?v=20260906y')
t = t.replace('mobile.css?v=20260906x', 'mobile.css?v=20260906y')
assert 'href="/style.css"' in t
t = t.replace('href="/style.css"', 'href="/style.css?v=20260906y"')
io.open('web/chart.html', 'w', encoding='utf-8', newline='').write(t)

a = io.open('web/app.js', encoding='utf-8').read()
old = "from './lib/wheel-picker.js?v=20260906x'"
assert old in a
a = a.replace(old, "from './lib/wheel-picker.js?v=20260906y'")
io.open('web/app.js', 'w', encoding='utf-8', newline='').write(a)
print('stamped -> y (app + wheel-picker + mobile.css + style.css)')