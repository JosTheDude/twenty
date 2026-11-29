#!/bin/sh
# Prints the Homebrew cask for the zip build.sh made. The release workflow pushes it to JosTheDude/homebrew-tap.
set -eu
cd "$(dirname "$0")/.."
VERSION=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" Resources/Info.plist)
SHA=$(shasum -a 256 "build/Twenty-$VERSION.zip" | cut -d' ' -f1)
cat <<CASK
cask "twenty" do
  version "$VERSION"
  sha256 "$SHA"

  url "https://github.com/JosTheDude/twenty/releases/download/v#{version}/Twenty-#{version}.zip"
  name "Twenty"
  desc "Menu bar reminder for the 20-20-20 eye break rule"
  homepage "https://github.com/JosTheDude/twenty"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on macos: :sonoma

  app "Twenty.app"

  # Release builds are not notarized, so Gatekeeper would block the first launch.
  postflight_steps do
    run "/usr/bin/xattr", args: ["-dr", "com.apple.quarantine", "{{appdir}}/Twenty.app"]
  end

  uninstall quit: "io.github.josthedude.Twenty"

  zap trash: "~/Library/Preferences/io.github.josthedude.Twenty.plist"
end
CASK
