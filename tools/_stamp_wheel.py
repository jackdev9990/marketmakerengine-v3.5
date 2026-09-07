import io

for path, olds in [('web/chart.html', ['app.js?v=20260906w', 'mobile.css?v=20260906w', 'mobile.css?v=20260906w'.replace('mobile', 'none')])]: pass

t = io.open('web/chart.html', encoding='utf-8').read()
assert 'app.js?v=20260906w' in t
t = t.replace('app.js?v=20260906w', 'app.js?v=20260906x')
t = t.replace('mobile.css?v=20260906w', 'mobile.css?v=20260906x')  # in case rerun
t = t.replace('href="/mobile.css?v=20260906x"', 'href="/mobile.css?v=20260906x"')
io.open('web/chart.html', 'w', encoding='utf-8', newline='').write(t)

a = io.open('web/app.js', encoding='utf-8').read()
old = "from './lib/wheel-picker.js?v=20260906w'"
assert old in a
a = a.replace(old, "from './lib/wheel-picker.js?v=20260906x'")
io.open('web/app.js', 'w', encoding='utf-8', newline='').write(a)
print('stamped -> x')