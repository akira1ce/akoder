#!/bin/bash
# Builds an arm64 DMG without leaving signing to electron-builder.
#
# `electron-builder --mac dmg` signs every file of the bundle through @electron/osx-sign and asks
# Apple's timestamp server each time; on this network that step sits for minutes without progress.
# So: pack unsigned (`identity=null`), sign the finished bundle in one `codesign --deep` pass, then
# wrap it in a DMG. The signature still lets LaunchServices route `akoder://`, which Vibe Island
# needs; notarization is not done, so other machines must confirm Gatekeeper once (right-click → Open).
set -euo pipefail
cd "$(dirname "$0")/.."

APP="dist/mac-arm64/Akoder.app"
VERSION=$(node -p "require('./package.json').version")
DMG="dist/Akoder-${VERSION}-arm64.dmg"

yarn build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac --dir --arm64 --config.mac.identity=null

IDENTITY=$(security find-identity -v -p codesigning | awk '/Apple Development|Developer ID Application/ {print $2; exit}')
if [ -n "$IDENTITY" ]; then
  echo "signing $APP with $IDENTITY"
  codesign --force --deep --sign "$IDENTITY" "$APP"
  codesign --verify --deep --strict "$APP"
else
  echo "no signing identity found; the app will be unsigned and akoder:// will not route"
fi

echo "building $DMG"
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
rm -f "$DMG"
hdiutil create -volname Akoder -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null
du -sh "$DMG"
