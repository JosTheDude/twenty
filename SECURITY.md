# Security

## What Twenty accesses

- **Camera and microphone:** only whether a device is busy, through CoreMediaIO and CoreAudio. Twenty never opens a device or reads audio or video, so macOS never asks for permission.
- **Network:** one request a day to `api.github.com` for the latest release number, so the menu can mention updates. It sends no settings or usage data. Turn it off in Settings or set `checkForUpdates` to false.
- **Data:** settings and streak counts in its own preferences domain, `io.github.josthedude.Twenty`. None of it leaves the Mac.

## Reporting a vulnerability

Please report vulnerabilities privately through [GitHub security advisories](https://github.com/JosTheDude/twenty/security/advisories/new), not public issues. Only the latest release gets security fixes.
