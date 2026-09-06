import io, shutil

WEB = '/opt/liquiditycharts/web'

def backup(rel):
    shutil.copy2(WEB + '/' + rel, '/root/' + rel.replace('/', '_') + '.bak-wheel')

for rel in ('app.js', 'chart.html', 'mobile.css'):
    backup(rel)
print('backups done')

# app.js, chart.html and mobile.css are replaced wholesale - the local mirror was byte-identical
# to the VPS before this round's edits (md5-verified), so scp-up IS the patch.
print('OK')