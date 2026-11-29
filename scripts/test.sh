#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
TEST_DIR=$(mktemp -d)
trap 'rm -rf "$TEST_DIR"' EXIT
APP="$TEST_DIR/TwentyTests.app"
mkdir -p "$APP/Contents/MacOS"
cp Resources/Info.plist "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c 'Set CFBundleIdentifier io.github.josthedude.TwentyTests' "$APP/Contents/Info.plist"
swiftc -parse-as-library -swift-version 5 -D TESTING -target "$(uname -m)-apple-macos14" \
    Sources/Twenty/*.swift Tests/SleepTests.swift -o "$APP/Contents/MacOS/Twenty"
"$APP/Contents/MacOS/Twenty"
