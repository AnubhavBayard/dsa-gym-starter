import BackgroundTasks
import Capacitor
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    /// named in Info.plist too (BGTaskSchedulerPermittedIdentifiers)
    private static let refresh = "com.dsagym.phone.refresh"

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.refresh, using: nil) { task in
            Self.bookRefresh()
            let work = Task {
                await Contests.refresh()
                task.setTaskCompleted(success: !Task.isCancelled)
            }
            task.expirationHandler = { work.cancel() }
        }
        return true
    }

    func applicationDidEnterBackground(_ application: UIApplication) { Self.bookRefresh() }

    /// Asks iOS to let the app read the lists again after 6 hours. When, or whether, is up to iOS (how often the app is used).
    private static func bookRefresh() {
        let r = BGAppRefreshTaskRequest(identifier: refresh)
        r.earliestBeginDate = Date(timeIntervalSinceNow: 6 * 3600)
        do { try BGTaskScheduler.shared.submit(r) } catch { Contests.log.error("background read not booked: \(String(describing: error), privacy: .public)") }
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }
}
