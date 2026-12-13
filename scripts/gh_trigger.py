# -*- coding: utf-8 -*-
"""重跑失败 run，或者用 workflow_dispatch 触发一次新构建，并打印 run id。"""
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request

REPO = 'fxq134679a/mie-app'
API = 'https://api.github.com/repos/' + REPO


def token():
    out = subprocess.run(['git', 'credential', 'fill'],
                         input='protocol=https\nhost=github.com\n\n',
                         capture_output=True, text=True, cwd=r'D:\A\html\mie-app').stdout
    return [l.split('=', 1)[1] for l in out.splitlines() if l.startswith('password=')][0]


def call(path, tok, method='GET', payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    req.add_header('Authorization', 'Bearer ' + tok)
    req.add_header('Accept', 'application/vnd.github+json')
    req.add_header('User-Agent', 'mie-deploy')
    if data:
        req.add_header('Content-Type', 'application/json')
    try:
        r = urllib.request.urlopen(req, timeout=60)
        body = r.read()
        return r.status, body
    except urllib.error.HTTPError as e:
        return e.code, e.read()


mode = sys.argv[1]
tok = token()

if mode == 'rerun':
    rid = sys.argv[2]
    st, body = call('/actions/runs/%s/rerun' % rid, tok, 'POST', {})
    print('rerun status', st, body[:300])
elif mode == 'dispatch':
    st, body = call('/actions/workflows/ios-build.yml/dispatches', tok, 'POST',
                    {'ref': 'main', 'inputs': {'runner': sys.argv[2] if len(sys.argv) > 2 else 'macos-26'}})
    print('dispatch status', st, body[:300])

time.sleep(5)
st, body = call('/actions/runs?per_page=3', tok)
runs = json.loads(body)['workflow_runs']
for r in runs:
    print(r['id'], r['status'], r['conclusion'], r['head_sha'][:7], r['created_at'], r['event'])
