import SwiftUI

// Asks GitHub for the latest release at launch and once a day. This is the only network request Twenty makes.
@MainActor
final class Updates: ObservableObject {
    @Published private(set) var latest: String? // a newer version than this one, if any
    private var timer: Timer?
    static let releases = URL(string: "https://github.com/JosTheDude/twenty/releases/latest")!
    nonisolated static let current = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
    static let viaHomebrew = ["/opt/homebrew/Caskroom/twenty", "/usr/local/Caskroom/twenty"].contains { FileManager.default.fileExists(atPath: $0) }

    init() {
        UserDefaults.standard.register(defaults: [Key.checkUpdates: true])
        check()
    }

    func check() {
        timer?.invalidate()
        guard UserDefaults.standard.bool(forKey: Key.checkUpdates) else { latest = nil; return }
        timer = Timer.scheduledTimer(withTimeInterval: 24 * 60 * 60, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.check() }
        }
        Task {
            struct Release: Decodable { let tag_name: String }
            let api = URL(string: "https://api.github.com/repos/JosTheDude/twenty/releases/latest")!
            guard let (data, _) = try? await URLSession.shared.data(from: api),
                  let tag = try? JSONDecoder().decode(Release.self, from: data).tag_name else { return } // offline: try again tomorrow
            let version = String(tag.trimmingPrefix("v"))
            latest = Self.isNewer(version) ? version : nil
        }
    }

    nonisolated static func isNewer(_ version: String, than installed: String = current) -> Bool {
        version.compare(installed, options: .numeric) == .orderedDescending
    }

    // Homebrew installs upgrade through brew so its records stay right; everyone else gets the release page.
    func install() {
        if Self.viaHomebrew {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString("brew upgrade --cask twenty", forType: .string)
        } else {
            NSWorkspace.shared.open(Self.releases)
        }
    }
}
