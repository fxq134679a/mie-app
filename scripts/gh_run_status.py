# -*- coding: utf-8 -*-
"""列出 ios-build 最近几次运行的状态（不下载，只看进度）。"""
import json
import subprocess
import urllib.request

REPO = 'fxq134679a/mie-app'
API = 'https://api.github.com/repos/' + REPO


def token():
    out = subprocess.run(['git', 'credential', 'fill'],
                         input='protocol=https\nhost=github.com\n\n',
                         capture_output=True, text=True, cwd=r'D:\A\html\mie-app').stdout
    return [l.split('=', 1)[1] for l in out.splitlines() if l.startswith('password=')][0]


def api(path, tok):
    req = urllib.request.Request(API + path)
    req.add_header('Authorization', 'Bearer ' + tok)
    req.add_header('Accept', 'application/vnd.github+json')
    req.add_header('User-Agent', 'mie-deploy')
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def main():
    tok = token()
    runs = api('/actions/runs?per_page=8', tok)
    for r in runs['workflow_runs']:
        print(r['id'], r['name'], r['status'], r['conclusion'], r['head_sha'][:7], r['created_at'])
    if runs['workflow_runs']:
        r = runs['workflow_runs'][0]
        print('\nlatest:', r['id'], r['status'], r['conclusion'], r['html_url'])


if __name__ == '__main__':
    main()
