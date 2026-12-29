#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="$PWD/sdk"; bt="$sdk/android-15"; platform="$sdk/android-35/android.jar"; out="$PWD/release/FEP-Music.apk"
site="${1:-../public}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"/{obj,res,tools} release
mkdir -p "$work/res/assets"
cp "$site"/assets/{bold.ttf,regular.ttf,OFL.txt,fep-*.webp,fep-*.svg,fep-icon-*.png} "$work/res/assets/"
cp "$site"/{index.html,endpoint.js,uploads.js,uploads.css,access.js,discovery.js,rework.css,music.js,music.css,lyrics.js,lyrics.css,updates.js,updates.css,manifest.webmanifest,icon-192.png,icon-512.png} "$work/res/"
# Only the packaged app can pair with a different HTTPS instance.
sed -i "s/connect-src 'self'/connect-src 'self' https:/" "$work/res/index.html"
java -jar "$sdk/ecj.jar" -proc:none -1.8 -nowarn -classpath "$platform" -d "$work/obj" src/*.java
"$bt/d8" --lib "$platform" --min-api 26 --output "$work/obj" "$work"/obj/com/fepmods/music/online/*.class
"$bt/aapt2" compile --dir res -o "$work/res.zip"
"$bt/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$work/res" -0 mp3 -0 webp -0 ttf -o "$work/obj/app.apk" "$work/res.zip"
(cd "$work/obj"; zip -q -0 app.apk classes.dex)
"$bt/zipalign" -f -p 4 "$work/obj/app.apk" "$work/aligned.apk"
"$bt/apksigner" sign --ks secret/release.p12 --ks-key-alias fep-online --ks-pass file:secret/pass --v4-signing-enabled false --out "$out" "$work/aligned.apk"
"$bt/apksigner" verify --verbose --print-certs "$out"
"$bt/zipalign" -c -p 4 "$out"
"$bt/aapt" dump badging "$out" > "$work/info"
grep -E 'package:|sdkVersion|launchable-activity|uses-permission' "$work/info"
code=$(sed -n "s/.*versionCode='\([0-9]*\)'.*/\1/p" "$work/info")
name=$(sed -n "s/.*versionName='\([^']*\)'.*/\1/p" "$work/info")
min=$(sed -n "s/^sdkVersion:'\([0-9]*\)'.*/\1/p" "$work/info")
grep -q "^package: name='com.fepmods.music.online' " "$work/info"
grep -q "FEP MUSIC · $name" "$site/index.html"
java -jar "$sdk/ecj.jar" -proc:none -1.8 -nowarn -d "$work/tools" src/Channel.java tools/Publish.java
java -cp "$work/tools" com.fepmods.music.online.Publish "$code" "$name" "$min"
sha256sum "$out"
