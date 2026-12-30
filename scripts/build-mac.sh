#!/usr/bin/env bash
# Builds "Nawaz Board.app" and "Nawaz Board.dmg" for macOS (Apple Silicon).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

BUN="${FREEBUFF_BUN:-$HOME/.bun/bin/bun}"
APP_NAME="Nawaz Board"
BUILD="$ROOT/build"
DIST="$ROOT/dist"
APP="$DIST/$APP_NAME.app"
STAGE="$BUILD/dmg"

ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"
if [ ! -d "$ELECTRON_APP" ]; then
  echo "Electron is not installed. Run: bun add -d electron && bun node_modules/electron/install.js"
  exit 1
fi

rm -rf "$BUILD" "$DIST" "$ROOT/$APP_NAME.dmg" "$DIST/$APP_NAME.dmg"
mkdir -p "$BUILD" "$DIST"

# 1. Icon: white tile with black "BOARD" text, rendered with Chromium so it uses the app font
"$ELECTRON_APP/Contents/MacOS/Electron" scripts/icon-main.cjs "$BUILD/icon-1024.png"
ICONSET="$BUILD/icon.iconset"
mkdir -p "$ICONSET"
for size in 16 32 64 128 256 512; do
  sips -z $size $size "$BUILD/icon-1024.png" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  dbl=$((size * 2))
  sips -z $dbl $dbl "$BUILD/icon-1024.png" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$BUILD/icon.icns"

# 2. App bundle from the Electron app
cp -R "$ELECTRON_APP" "$APP"
RES="$APP/Contents/Resources"
rm -f "$RES/default_app.asar"
mkdir -p "$RES/app"
cp electron/main.js "$RES/app/main.js"
cp electron/preload.js "$RES/app/preload.js"
cp -R public "$RES/app/public"
cat > "$RES/app/package.json" <<'JSON'
{
  "name": "nawaz-board",
  "productName": "Nawaz Board",
  "version": "0.1.0",
  "private": true,
  "main": "main.js"
}
JSON
cp "$BUILD/icon.icns" "$RES/icon.icns"
cp "$BUILD/icon.icns" "$RES/electron.icns"

PLIST="$APP/Contents/Info.plist"
PB=/usr/libexec/PlistBuddy
$PB -c "Set :CFBundleName '$APP_NAME'" "$PLIST"
$PB -c "Set :CFBundleDisplayName '$APP_NAME'" "$PLIST"
$PB -c "Set :CFBundleIdentifier 'com.nawaz.board'" "$PLIST"
$PB -c "Set :CFBundleShortVersionString '0.1.0'" "$PLIST"
$PB -c "Set :CFBundleVersion '1'" "$PLIST"
$PB -c "Set :CFBundleIconFile 'icon.icns'" "$PLIST"
$PB -c "Set :LSApplicationCategoryType 'public.app-category.video'" "$PLIST"
# Drop the Electron demo helpers that are not needed.
rm -f "$RES/electron.icns"

# 3. Ad-hoc sign so the app runs on this Mac (not notarized)
codesign --force --deep --sign - "$APP"

# 4. DMG with an Applications shortcut for drag-to-install
mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -volname "$APP_NAME" -srcfolder "$STAGE" -ov -format UDZO -fs HFS+ "$DIST/$APP_NAME.dmg" >/dev/null

rm -rf "$STAGE"
echo "Built: $DIST/$APP_NAME.app"
echo "Built: $DIST/$APP_NAME.dmg"
du -sh "$APP" "$DIST/$APP_NAME.dmg"
