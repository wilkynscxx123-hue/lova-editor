#!/bin/bash
# Builds LovaEditor.app without an Xcode project. Usage: ios/build.sh iphoneos|iphonesimulator <output folder>
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=$1; app="$2/LovaEditor.app"; mkdir -p "$app"
[ "$sdk" = iphoneos ] && { target=arm64-apple-ios16.4; platform=iPhoneOS; } || { target="$(uname -m)-apple-ios16.4-simulator"; platform=iPhoneSimulator; }
xcrun -sdk "$sdk" swiftc -parse-as-library -O -target "$target" ios/App.swift -o "$app/LovaEditor"
sed "s/PLATFORM/$platform/" ios/Info.plist > "$app/Info.plist"; plutil -convert binary1 "$app/Info.plist"
printf 'APPL????' > "$app/PkgInfo"
cp ios/icons/*.png "$app/"; cp -R www "$app/www"
