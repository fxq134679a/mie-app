# -*- coding: utf-8 -*-
"""用凭据库里的 token 推送（不走 GUI 弹窗）。"""
import subprocess, sys

REPO = 'fxq134679a/mie-app'
CWD = r'D:\A\html\mie-app'

out = subprocess.run(['git', 'credential', 'fill'],
                     input='protocol=https\nhost=github.com\n\n',
                     capture_output=True, text=True, cwd=CWD).stdout
user, tok = None, None
for line in out.splitlines():
    if line.startswith('username='):
        user = line.split('=', 1)[1]
    if line.startswith('password='):
        tok = line.split('=', 1)[1]
if not tok:
    print('NO-TOKEN')
    sys.exit(1)

url = 'https://%s:%s@github.com/%s.git' % (user or 'x-access-token', tok, REPO)
r = subprocess.run(['git', 'pull', '--rebase', url, 'main'], capture_output=True, text=True, cwd=CWD, timeout=900)
for line in (r.stdout + r.stderr).splitlines():
    if tok not in line:
        print(line)
print('pull rc', r.returncode)
if r.returncode != 0:
    sys.exit(r.returncode)
r = subprocess.run(['git', 'push', url, 'main'], capture_output=True, text=True, cwd=CWD, timeout=900)
# 只打印干净的结果，不带 token
for line in (r.stdout + r.stderr).splitlines():
    if tok not in line:
        print(line)
print('rc', r.returncode)
sys.exit(r.returncode)
