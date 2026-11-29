import SwiftUI

@main
struct SleepTests {
    @MainActor
    static func main() {
        _ = NSApplication.shared
        let defaults = UserDefaults.standard
        defaults.set(20.0, forKey: Key.work)
        defaults.set(0.0, forKey: Key.warn)
        defaults.set(0.0, forKey: Key.glow)
        defaults.set(false, forKey: Key.chime)
        defaults.set(7, forKey: Key.streak)
        defer { defaults.removePersistentDomain(forName: Bundle.main.bundleIdentifier!) }

        assert(Updates.isNewer("1.10.0", than: "1.9.0") && Updates.isNewer("2.0", than: "1.5.0"))
        assert(!Updates.isNewer("1.5.0", than: "1.5.0") && !Updates.isNewer("1.4.9", than: "1.5.0"))

        let model = Model()
        func runTimers() { RunLoop.current.run(until: Date().addingTimeInterval(0.3)) }
        func screen(_ name: Notification.Name) {
            NSWorkspace.shared.notificationCenter.post(name: name, object: nil)
        }
        func checkAwake() {
            assert(model.sleepEnds == nil && !model.paused && model.breakEnds == nil)
            assert(model.remaining > 1198 && model.remaining <= 1200)
            assert(defaults.integer(forKey: Key.streak) == 7)
        }

        model.sleep(for: 30)
        let deadline = model.sleepEnds!
        assert(abs(deadline.timeIntervalSinceNow - 1800) < 1)
        model.restart()
        assert(model.sleepEnds == deadline)
        screen(NSWorkspace.screensDidSleepNotification)
        screen(NSWorkspace.screensDidWakeNotification)
        assert(model.sleepEnds == deadline)
        model.wakeUp()
        checkAwake()

        defaults.set(0.001, forKey: Key.work)
        model.restart()
        model.sleep(for: 30)
        runTimers()
        assert(model.sleepEnds != nil && model.breakEnds == nil && !model.waiting)
        defaults.set(20.0, forKey: Key.work)

        model.sleep(for: 0.001)
        runTimers()
        checkAwake()

        model.sleep(for: 0.001)
        model.sleep(for: 60)
        let extended = model.sleepEnds
        runTimers()
        assert(model.sleepEnds == extended)

        model.togglePause()
        assert(model.paused && model.sleepEnds == nil)
        runTimers()
        assert(model.paused)
        model.sleep(for: 0.001)
        assert(!model.paused)
        runTimers()
        checkAwake()

        model.sleep(for: 0.001)
        screen(NSWorkspace.screensDidSleepNotification)
        runTimers()
        screen(NSWorkspace.screensDidWakeNotification)
        checkAwake()

        model.sleep(for: 0.001)
        screen(NSWorkspace.screensDidSleepNotification)
        Thread.sleep(forTimeInterval: 0.08)
        screen(NSWorkspace.screensDidWakeNotification)
        checkAwake()

        model.sleep(for: 0.001)
        model.startBreak(quiet: true)
        let breakEnds = model.breakEnds
        runTimers()
        assert(model.sleepEnds == nil && model.breakEnds == breakEnds)
        model.sleep(for: 15)
        assert(model.breakEnds == nil && !model.waiting)
        assert(defaults.integer(forKey: Key.streak) == 7)
        model.wakeUp()
        checkAwake()
        model.togglePause()
        print("sleep tests passed")
    }
}
