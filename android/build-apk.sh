#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT/android"
WEB_DIR="$ROOT/web"
BUILD_DIR="$ANDROID_DIR/build"
RELEASE_DIR="$ROOT/release"
OUT_APK="$RELEASE_DIR/VanguardFPS.apk"

SDK_ROOT="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$(ls -1d "$SDK_ROOT/build-tools"/* 2>/dev/null | sort -V | tail -n 1)"
PLATFORM_JAR="$(ls -1 "$SDK_ROOT/platforms"/android-3*/android.jar 2>/dev/null | sort -V | tail -n 1)"

if [[ -z "$BUILD_TOOLS" || -z "$PLATFORM_JAR" ]]; then
  echo "ERROR: Android SDK build-tools or platform android.jar not found under $SDK_ROOT"
  exit 1
fi

echo "==> Using build-tools: $BUILD_TOOLS"
echo "==> Using platform:    $PLATFORM_JAR"

# 1. Build web bundle and copy into android/assets/www
echo "==> Building web FPS bundle..."
npm run build --prefix "$WEB_DIR"
rm -rf "$ANDROID_DIR/assets/www"
mkdir -p "$ANDROID_DIR/assets/www"
cp -r "$WEB_DIR/dist/"* "$ANDROID_DIR/assets/www/"

# 2. Clean build staging dir
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/compiled_res" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$RELEASE_DIR"

# 3. Compile Android resources with aapt2
echo "==> Compiling resources (aapt2)..."
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/compiled_res/res.zip"

# 4. Link resources & assets, generate R.java and unaligned APK
echo "==> Linking APK & generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  --auto-add-overlay \
  -o "$BUILD_DIR/base.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$ANDROID_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  "$BUILD_DIR/compiled_res/res.zip"

# 5. Compile Java sources targeting Java 11 bytecode (compatible with d8 + minSdk 24)
echo "==> Compiling Java sources..."
mapfile -t JAVA_FILES < <(find "$ANDROID_DIR/src" "$BUILD_DIR/gen" -name "*.java" | sort)
javac --release 11 -classpath "$PLATFORM_JAR" -d "$BUILD_DIR/classes" "${JAVA_FILES[@]}"

# 6. Dex bytecode with d8
echo "==> Converting bytecode to classes.dex (d8)..."
mapfile -t CLASS_FILES < <(find "$BUILD_DIR/classes" -name "*.class" | sort)
"$BUILD_TOOLS/d8" --lib "$PLATFORM_JAR" --min-api 24 --output "$BUILD_DIR" "${CLASS_FILES[@]}"

# 7. Inject classes.dex into APK
echo "==> Packaging classes.dex into APK..."
cp "$BUILD_DIR/base.apk" "$BUILD_DIR/unsigned.apk"
(cd "$BUILD_DIR" && zip -qj unsigned.apk classes.dex)

# 8. Zipalign
echo "==> Aligning APK (zipalign)..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

# 9. Generate signing keystore if missing & sign APK (v1 + v2 + v3)
KEYSTORE="$ANDROID_DIR/debug.keystore"
if [[ ! -f "$KEYSTORE" ]]; then
  echo "==> Generating debug keystore..."
  keytool -genkeypair -v -keystore "$KEYSTORE" \
    -storepass android -alias androiddebugkey -keypass android \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=VanguardFPS,O=Vanguard,C=IN" >/dev/null 2>&1
fi

echo "==> Signing APK (apksigner)..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --ks-key-alias androiddebugkey \
  --key-pass pass:android \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

# 10. Verify signed APK
echo "==> Verifying APK..."
"$BUILD_TOOLS/apksigner" verify --print-certs "$OUT_APK" | sed -n '1,5p'
"$BUILD_TOOLS/aapt2" dump badging "$OUT_APK" | sed -n '1,12p'
ls -lh "$OUT_APK"
echo "==> DONE: $OUT_APK"
