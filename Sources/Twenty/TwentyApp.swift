import SwiftUI

// Settings keys. Any of them can be overridden for testing, e.g. `Twenty -workMinutes 0.1`
enum Key {
    static let work = "workMinutes", rest = "breakSeconds", snooze = "snoozeMinutes", warn = "warnSeconds", glow = "glowSeconds", glowWidth = "glowWidth", warnSound = "warnSound"
    static let chime = "chime", holdInCalls = "holdInCalls", video = "whileVideoPlays", streak = "streak", best = "bestStreak"
}

#if !TESTING
@main
#endif
struct TwentyApp: App {
    @StateObject private var model = Model()

    var body: some Scene {
        MenuBarExtra {
            MenuView(model: model)
        } label: {
            Image(nsImage: menuBarIcon(paused: model.paused || model.sleepEnds != nil))
        }
        .menuBarExtraStyle(.window)

        Settings {
            SettingsView(model: model)
        }
    }
}
