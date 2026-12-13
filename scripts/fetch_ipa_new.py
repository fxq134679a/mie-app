# -*- coding: utf-8 -*-
"""轮询指定 run 直到完成，然后下载 artifact(ipa) 并解包校验。"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile

REPO = 'fxq134679a/mie-app'
API = 'https://api.github.com/repos/' + REPO
OUT = r'D:\A\html\mie-app\build\unzip_new'
RUN_ID = sys.argv[1] if len(sys.argv) > 1 else None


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
    rid = RUN_ID or str(api('/actions/runs?per_page=1', tok)['workflow_runs'][0]['id'])
    print('watch run', rid, flush=True)

    status, concl = None, None
    for i in range(120):
        d = api('/actions/runs/' + rid, tok)
        status, concl = d['status'], d['conclusion']
        print(time.strftime('%H:%M:%S'), status, concl, flush=True)
        if status == 'completed':
            break
        time.sleep(30)

    if concl != 'success':
        print('BUILD-FAILED', concl)
        sys.exit(1)

    arts = api('/actions/runs/' + rid + '/artifacts', tok).get('artifacts', [])
    print('artifacts:', [(a['name'], a['size_in_bytes'], a['expired']) for a in arts])
    cand = [a for a in arts if 'ipa' in a['name'].lower()] or arts
    if not cand:
        print('NO-ARTIFACT')
        sys.exit(1)
    a = cand[0]
    os.makedirs(OUT, exist_ok=True)
    zpath = os.path.join(OUT, 'artifact.zip')
    url = API + '/actions/artifacts/%d/zip' % a['id']
    print('download', a['name'], a['size_in_bytes'], flush=True)
    r = subprocess.run(['curl', '-sS', '-L', '--retry', '5', '--retry-delay', '3',
                        '--connect-timeout', '30', '-H', 'Authorization: Bearer ' + tok,
                        '-H', 'User-Agent: mie-deploy', '-o', zpath, url],
                       capture_output=True, text=True)
    print('curl rc', r.returncode, r.stderr.strip()[:300])
    print('zip size', os.path.getsize(zpath) if os.path.exists(zpath) else 'MISSING')

    with zipfile.ZipFile(zpath) as z:
        bad = z.testzip()
        print('zip integrity:', 'OK' if bad is None else 'BAD ' + str(bad))
        names = z.namelist()
        print('members:', names)
        for n in names:
            if n.lower().endswith('.ipa'):
                z.extract(n, OUT)
                p = os.path.join(OUT, n)
                print('IPA', p, os.path.getsize(p))
                # 检查 Payload/App.app
                with zipfile.ZipFile(p) as zi:
                    bad2 = zi.testzip()
                    print('ipa integrity:', 'OK' if bad2 is None else 'BAD ' + str(bad2))
                    ipa_names = zi.namelist()
                print('ipa entries:', len(ipa_names))
                for key in ['Payload/App.app/Info.plist',
                            'Payload/App.app/public/index.html']:
                    print(' has', key, key in ipa_names)


if __name__ == '__main__':
    main()
