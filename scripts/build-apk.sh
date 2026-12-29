#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-/opt/android-sdk}"
BUILD_TOOLS="$SDK/build-tools/35.0.0"
PLATFORM_JAR="$SDK/platforms/android-35/android.jar"
OUT_DIR="$ROOT/build_out"
WORK="/tmp/cricpulse_apk_build"

rm -rf "$WORK"
mkdir -p "$WORK/gen" "$WORK/classes" "$WORK/apk_stage/assets/www" "$OUT_DIR"

echo "1. Building fresh SEO & offline web bundle..."
cd "$ROOT"
npm run build
cp -r "$ROOT/dist/"* "$WORK/apk_stage/assets/www/"

echo "2. Compiling Android resources (aapt2)..."
sed 's/<manifest /<manifest package="com.cricpulse.live" /' "$ROOT/android/app/src/main/AndroidManifest.xml" > "$WORK/AndroidManifest.xml"
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT/android/app/src/main/res" -o "$WORK/res_flat.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$WORK/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$WORK/AndroidManifest.xml" \
  --java "$WORK/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code 1 \
  --version-name "1.0.0-prototype" \
  "$WORK/res_flat.zip"

echo "3. Compiling Java & Dalvik bytecode (javac -> d8)..."
javac --release 17 -cp "$PLATFORM_JAR" \
  -d "$WORK/classes" \
  "$WORK/gen/com/cricpulse/live/R.java" \
  "$ROOT/android/app/src/main/java/com/cricpulse/live/MainActivity.java"

"$BUILD_TOOLS/d8" --min-api 24 --output "$WORK/apk_stage/" "$WORK/classes/com/cricpulse/live/"*.class

echo "4. Packaging, aligning & signing CricPulse-Live-Prototype.apk..."
cp "$WORK/base.apk" "$WORK/merged.apk"
(cd "$WORK/apk_stage" && python3 -c '
import zipfile, os
with zipfile.ZipFile("../merged.apk", "a", zipfile.ZIP_DEFLATED) as zf:
    zf.write("classes.dex", "classes.dex")
    for dp, _, fns in os.walk("assets"):
        for fn in fns:
            full = os.path.join(dp, fn)
            zf.write(full, full)
')

"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK/merged.apk" "$WORK/aligned.apk"

KEYSTORE="$OUT_DIR/prototype-debug.jks"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v -keystore "$KEYSTORE" -storepass android -keypass android \
    -alias cricpulsedev -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=CricPulse Dev, OU=Mobile, O=CricPulse, L=Mumbai, ST=MH, C=IN" >/dev/null 2>&1
fi

APK_PATH="$OUT_DIR/CricPulse-Live-Prototype.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-pass pass:android --key-pass pass:android \
  --out "$APK_PATH" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose "$APK_PATH"
ls -lh "$APK_PATH"
