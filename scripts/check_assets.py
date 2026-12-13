# -*- coding: utf-8 -*-
"""扫描 index.html 引用的本地 script/link 资源，确认都在 IPA 里。"""
import re
import zipfile
from urllib.parse import urlparse

IPA = r"D:\A\html\mie-app\build\unzip_new\Oto-unsigned.ipa"
LOCAL_INDEX = r"D:\A\html\mie-app\www\index.html"

html = open(LOCAL_INDEX, encoding='utf-8').read()
refs = set()
for m in re.finditer(r'<(?:script|link)\b[^>]*?(?:src|href)\s*=\s*["\']([^"\']+)["\']', html, re.I):
    refs.add(m.group(1))

z = zipfile.ZipFile(IPA)
names = set(z.namelist())
prefix = 'Payload/App.app/public/'

missing, checked = [], 0
for r in sorted(refs):
    if r.startswith(('http:', 'https:', '//', 'data:', '#', 'mailto:')):
        continue
    p = urlparse(r).path
    if not p or p.startswith('/'):
        continue
    checked += 1
    if prefix + p not in names:
        missing.append(r)

print('local refs checked:', checked)
print('missing:', missing if missing else 'none')
print('index 1-byte diff tail:', repr(html[-3:]), '| ipa tail:',
      repr(z.read(prefix + 'index.html').decode('utf-8')[-3:]))
