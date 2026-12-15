import Capacitor
import UIKit
import UserNotifications

/// The app's one screen: Capacitor's web view, with our plugin in it (Main.storyboard names this class)
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ContestAlarmsPlugin())
    }
}

/// The web page's side door (phone/src/alarms.ts): the stored list, his choices, and the reminders they make.
@objc(ContestAlarmsPlugin)
class ContestAlarmsPlugin: CAPPlugin, CAPBridgedPlugin, NotificationHandlerProtocol {
    let identifier = "ContestAlarmsPlugin"
    let jsName = "ContestAlarms"
    let pluginMethods: [CAPPluginMethod] = ["state", "refresh", "set", "test", "allowNotify", "allowFullScreen"]
        .map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    override func load() {
        bridge?.notificationRouter.localNotificationHandler = self
    }

    /// Books too: permission may have been given in iOS Settings since the last look
    @objc func state(_ call: CAPPluginCall) {
        Task { await Contests.book(); call.resolve(await state()) }
    }

    @objc func refresh(_ call: CAPPluginCall) {
        Task { await Contests.refresh(); call.resolve(await state()) }
    }

    /// Any of alarms.ts `Prefs`. A value that is not allowed is ignored.
    @objc func set(_ call: CAPPluginCall) {
        let d = Contests.store
        for k in ["on", "ratedOnly"] { if let v = call.getBool(k) { d.set(v, forKey: k) } }
        for (k, allowed) in Contests.allowed { if let v = call.getInt(k), allowed.contains(v) { d.set(v, forKey: k) } }
        if let v = call.getString("style"), v == "alarm" || v == "notify" { d.set(v, forKey: "style") }
        if let v = call.getArray("off") as? [String] { d.set(v, forKey: "off") }
        if let v = call.getArray("muted") as? [String] {
            // keep only contests still listed, so the list of muted ones does not grow for ever
            let listed = Set(Contests.load().list.map(\.key))
            d.set(v.filter(listed.contains), forKey: "muted")
        }
        state(call)
    }

    @objc func test(_ call: CAPPluginCall) {
        Task { await Contests.test(); call.resolve(await state()) }
    }

    /// iOS asks once for alarms and once for notifications (the morning list, heads-ups); after a no, only its Settings can change it
    @objc func allowNotify(_ call: CAPPluginCall) {
        Task {
            var refused = false
            if #available(iOS 26.0, *), Contests.style == "alarm", !RealAlarm.allowed {
                refused = !(await RealAlarm.ask())
            }
            let center = UNUserNotificationCenter.current()
            switch await center.notificationSettings().authorizationStatus {
            case .notDetermined: _ = try? await center.requestAuthorization(options: [.alert, .sound])
            case .denied: refused = true
            default: break
            }
            if refused {
                await MainActor.run { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }
            }
            state(call)
        }
    }

    /// Android only: an iPhone's alarms always fill the locked screen
    @objc func allowFullScreen(_ call: CAPPluginCall) { state(call) }

    private func state() async -> [String: Any] {
        let s = Contests.load()
        let status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        let notes = status == .authorized || status == .provisional
        var real = false, rings = notes
        if #available(iOS 26.0, *) {
            real = true
            if Contests.style == "alarm" { rings = RealAlarm.allowed }
        }
        var next: Any = NSNull()
        if let c = Contests.wanted().first { next = ["name": c.name, "at": c.start - Contests.lead] as [String: Any] }
        var o: [String: Any] = [
            "at": s.at.map { $0 as Any } ?? NSNull(), "errors": s.errors, "list": s.list.map(\.json),
            "on": Contests.on, "off": Contests.off, "muted": Contests.muted, "ratedOnly": Contests.ratedOnly, "style": Contests.style,
            "next": next, "perms": ["notify": rings, "fullScreen": true], "ios": ["alarms": real, "notes": notes],
        ]
        for k in Contests.allowed.keys { o[k] = Contests.choice(k) }
        return o
    }

    // ---- our notifications ----

    /// with the app open they show too
    func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    /// a tap opens the contest page (or just the app, for one without a page)
    func didReceive(response: UNNotificationResponse) {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let s = response.notification.request.content.userInfo["url"] as? String, let u = URL(string: s), u.scheme == "https" else { return }
        DispatchQueue.main.async { UIApplication.shared.open(u) }
    }
}
