#!/bin/zsh
# Builds "Karabinder.app" (menu bar app) into /Applications, with the server copied inside it.
# Re-run after changing Node versions or pulling an update.
set -euo pipefail
here=${0:A:h}
root=${here:h}
app="/Applications/Karabinder.app"
pkill -x Karabinder && sleep 1 || true # quit the running copy first (it resumes Karabiner if paused)
# The app's earlier name: quit it and move it to the Trash.
if [[ -d "/Applications/Keymap Studio.app" ]]; then
  pkill -x KeymapStudio && sleep 1 || true
  mv "/Applications/Keymap Studio.app" ~/.Trash/ 2>/dev/null || true
fi
node_path=$(/bin/zsh -lc 'command -v node' || true)
[[ -n $node_path ]] || { echo "Karabinder needs Node.js 18 or later: https://nodejs.org"; exit 1; }
version=$("$node_path" -p "require('$root/package.json').version")

rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/server"
swiftc -O -o "$app/Contents/MacOS/Karabinder" "$here/main.swift"
# The server runs from inside the app, so the cloned folder can be moved or deleted.
cp "$root"/{server.mjs,index.html,style.css,app.js,keys.js,model.js,package.json} "$app/Contents/Resources/server/"

# App icon (Dock and ⌘Tab while the window is open)
iconset="$(mktemp -d)/AppIcon.iconset"
mkdir -p "$iconset" "$app/Contents/Resources"
swift "$here/icon.swift" "$iconset/icon_512x512@2x.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$iconset/icon_512x512@2x.png" --out "$iconset/icon_${s}x${s}.png" >/dev/null
  [[ $s != 512 ]] && sips -z $((s*2)) $((s*2)) "$iconset/icon_512x512@2x.png" --out "$iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$app/Contents/Resources/AppIcon.icns"

cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Karabinder</string>
  <key>CFBundleDisplayName</key><string>Karabinder</string>
  <key>CFBundleIdentifier</key><string>in.pr4veen.karabinder</string>
  <key>CFBundleExecutable</key><string>Karabinder</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>KSNodePath</key><string>$node_path</string>
</dict></plist>
PLIST

codesign --force --sign - "$app" >/dev/null 2>&1 || true
echo "Built: $app"
