import XCTest

/// The whole way on a simulator (.github/workflows/ios.yml): the page, iOS's permission questions, and alarms and
/// notifications that really come up over the home screen. A simulator has no Silent switch and no lock button: those
/// two are for a real iPhone.
final class AlarmTests: XCTestCase {
    let app = XCUIApplication()
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() { continueAfterFailure = false }

    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    private func tap(_ e: XCUIElement, _ what: String, wait: TimeInterval = 15) {
        XCTAssert(e.waitForExistence(timeout: wait), "not on screen: \(what)\n\(app.debugDescription)")
        e.tap()
    }

    /// opens the app with everything allowed
    private func open() {
        if board.buttons["Stop"].exists { board.buttons["Stop"].tap() } // a ring a failed test left covers the page's buttons
        app.launch()
        XCTAssert(app.buttons["Settings"].waitForExistence(timeout: 60), "the page did not come up")
        sleep(3) // the splash
        shot("1 first screen")
        if app.buttons["Allow"].exists {
            app.buttons["Allow"].tap()
            // one question for alarms, one for notifications
            for i in 0..<2 {
                let yes = board.alerts.buttons["Allow"]
                if yes.waitForExistence(timeout: 10) { shot("2 question \(i + 1)"); yes.tap() }
            }
        }
        sleep(2)
        shot("3 allowed")
        XCTAssertFalse(app.buttons["Allow"].exists, "still asks for permission")
    }

    private func choose(_ name: String) {
        tap(app.buttons["Settings"], "Settings")
        let e = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch
        tap(e, name)
    }

    func test1AlarmRingsOverTheHomeScreenAndStops() {
        open()
        choose("Alarm")
        tap(app.buttons["Ring a test alarm"], "Ring a test alarm")
        XCUIDevice.shared.press(.home)
        let snooze = board.buttons["Snooze 5 min"]
        XCTAssert(snooze.waitForExistence(timeout: 40), "no alarm came up\n\(board.debugDescription)")
        shot("4 alarm")
        tap(board.buttons["Stop"], "Stop")
        XCTAssert(snooze.waitForNonExistence(timeout: 20), "Stop did not end the ring")
    }

    /// The Snooze action itself. That iOS finds it when the button is tapped needs an app signed with a team: it is for a
    /// real iPhone (linkd on a simulator: "Unable to get teamId").
    func test3SnoozeEndsTheRingAndRingsAgain() {
        app.launchArguments = ["-snooze-itself"]
        open()
        choose("Alarm")
        tap(app.buttons["Ring a test alarm"], "Ring a test alarm")
        let snooze = board.buttons["Snooze 5 min"]
        XCTAssert(snooze.waitForExistence(timeout: 40), "no alarm came up\n\(board.debugDescription)")
        XCTAssert(snooze.waitForNonExistence(timeout: 30), "Snooze did not end the ring\n\(board.debugDescription)")
        shot("5 snoozed")
        XCUIDevice.shared.press(.home)
        XCTAssert(snooze.waitForExistence(timeout: 330), "the snoozed alarm did not come back\n\(board.debugDescription)")
        shot("6 rings again")
        tap(board.buttons["Stop"], "Stop")
        XCTAssert(snooze.waitForNonExistence(timeout: 20), "Stop did not end the ring")
    }

    func test2NotificationStyle() {
        open()
        choose("Notification")
        tap(app.buttons["Send a test"], "Send a test")
        XCUIDevice.shared.press(.home)
        let banner = board.descendants(matching: .any).matching(NSPredicate(format: "identifier == 'NotificationShortLookView' AND label CONTAINS 'Test alarm'")).firstMatch
        XCTAssert(banner.waitForExistence(timeout: 40), "no notification came up\n\(board.debugDescription)")
        shot("7 notification")
    }
}
