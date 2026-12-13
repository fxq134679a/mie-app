# -*- coding: utf-8 -*-
"""取失败 run 的 job 列表 + 下载日志，打印 error: 行和尾部。"""
import io
import json
import subprocess
import sys
import zipfile
import urllib.request

REPO = 'fxq134679a/mie-app'
API = 'https://api.github.com/repos/' + REPO
RID = sys.argv[1]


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
    jobs = api('/actions/runs/%s/jobs' % RID, tok)
    for j in jobs['jobs']:
        print('JOB', j['name'], j['status'], j['conclusion'])
        for s in j['steps']:
            print('   ', s['number'], s['name'], s['status'], s['conclusion'])
    logz = r'D:\A\html\mie-app\build\logs_%s.zip' % RID
    req = urllib.request.Request(API + '/actions/runs/%s/logs' % RID)
    req.add_header('Authorization', 'Bearer ' + tok)
    req.add_header('User-Agent', 'mie-deploy')
    with urllib.request.urlopen(req, timeout=120) as r, open(logz, 'wb') as f:
        f.write(r.read())
    print('logs saved', logz)
    with zipfile.ZipFile(logz) as z:
        for name in z.namelist():
            txt = z.read(name).decode('utf-8', 'ignore')
            hits = [l for l in txt.splitlines() if 'error:' in l or 'ERROR' in l or '✗' in l]
            if hits:
                print('\n===== %s =====' % name)
                for h in hits[-30:]:
                    print(h[:400])
            if 'xcodebuild' in name.lower() or 'App' in name:
                pass
    # 打印失败步骤所在文件尾部
    with zipfile.ZipFile(logz) as z:
        for name in z.namelist():
            if 'failed' in name.lower() or 'App' in name:
                txt = z.read(name).decode('utf-8', 'ignore')
                print('\n----- tail of %s -----' % name)
                print('\n'.join(txt.splitlines()[-40:]))


if __name__ == '__main__':
    main()
