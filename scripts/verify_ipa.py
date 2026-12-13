# -*- coding: utf-8 -*-
import json
import plistlib
import zipfile

IPA = r"D:\A\html\mie-app\build\unzip_new\Oto-unsigned.ipa"
LOCAL_INDEX = r"D:\A\html\mie-app\www\index.html"

z = zipfile.ZipFile(IPA)
info = plistlib.loads(z.read('Payload/App.app/Info.plist'))
print('bundle:', info['CFBundleIdentifier'], '| ver', info['CFBundleShortVersionString'],
      info['CFBundleVersion'], '| minOS', info['MinimumOSVersion'],
      '| displayName', info.get('CFBundleDisplayName'))

names = z.namelist()
for k in ['Payload/App.app/public/index.html',
          'Payload/App.app/public/libs/echarts.min.js',
          'Payload/App.app/public/libs/mammoth.browser.min.js',
          'Payload/App.app/public/js/native-bridge.js',
          'Payload/App.app/public/js/main.js',
          'Payload/App.app/public/ring.wav',
          'Payload/App.app/Assets.car',
          'Payload/App.app/App',
          'Payload/App.app/embedded.mobileprovision']:
    print(('OK  ' if k in names else 'MISS'), k)

i = z.read('Payload/App.app/public/index.html')
print('index bytes', len(i),
      '| native-bridge', b'js/native-bridge.js' in i,
      '| echarts', b'libs/echarts.min.js' in i,
      '| mammoth', b'libs/mammoth.browser.min.js' in i)

cfg = json.loads(z.read('Payload/App.app/capacitor.config.json').decode('utf-8'))
print('appId', cfg.get('appId'), '| appName', cfg.get('appName'))
print('packageClassList:', cfg.get('packageClassList'))

local = open(LOCAL_INDEX, 'rb').read()
print('index identical to local www:', i == local, len(i), len(local))
print('total entries:', len(names))
