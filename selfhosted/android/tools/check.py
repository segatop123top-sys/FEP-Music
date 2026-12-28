#!/usr/bin/env python3
"""Run from the android folder after bash build.sh. Pass the previous APK path for an upgrade check."""
import json, tempfile, subprocess, sys, pathlib, hashlib, re
from pathlib import Path
assert Path('AndroidManifest.xml').is_file()
with tempfile.TemporaryDirectory() as out:
    jar='sdk/android-15/lib/apksigner.jar'
    apk=Path('release/FEP-Music.apk')
    data=json.loads(Path('release/update.json').read_text())
    assert data['schema']==1 and data['packageName']=='com.fepmods.music.online'
    assert data['sha256']==hashlib.sha256(apk.read_bytes()).hexdigest()
    aapt='sdk/android-15/aapt'
    def info(path):
        raw=subprocess.check_output([aapt,'dump','badging',path],text=True)
        return re.search("name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'",raw).groups(),int(re.search("sdkVersion:'([0-9]+)'",raw)[1])
    app,sdk=info(apk)
    assert app==(data['packageName'],str(data['versionCode']),data['versionName']) and sdk==data['minSdk']
    if len(sys.argv)>1:
        previous=info(sys.argv[1])[0]
        assert previous[0]==app[0] and int(previous[1])<int(app[1])
    subprocess.run(['java','-jar','sdk/ecj.jar','-proc:none','-1.8','-nowarn','-classpath',jar,'-d',out,'src/Channel.java','tools/Verify.java'],check=True)
    subprocess.run(['java','-classpath',out+':'+jar,'com.fepmods.music.online.Verify']+[str(data[k]) for k in ('versionCode','versionName','minSdk','size','sha256','notes','signature')]+sys.argv[1:2],check=True)
