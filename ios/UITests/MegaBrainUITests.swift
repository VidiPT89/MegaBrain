import XCTest

@MainActor
final class MegaBrainUITests: XCTestCase {
    override func setUp() { continueAfterFailure = true }

    private func launch(_ arguments: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = arguments
        app.launch()
        return app
    }

    private func shot(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func tab(_ app: XCUIApplication, _ name: String) { app.buttons[name].firstMatch.tap() }

    private func walk(language: String, theme: String, names: [String], prompt: String, comparePrompt: String, again: String) throws {
        let app = launch(["-language", language, "-appearance", theme, "-example"])
        XCTAssertTrue(app.buttons[prompt].waitForExistence(timeout: 10))
        shot("\(language)-0-welcome")
        app.buttons[prompt].tap()
        XCTAssertTrue(app.buttons[again].waitForExistence(timeout: 15))
        shot("\(language)-1-ask")
        try app.performAccessibilityAudit(for: [.contrast, .elementDetection, .hitRegion, .sufficientElementDescription, .trait]) { issue in
            print("AUDIT ask", issue.compactDescription, issue.element?.label ?? "-"); return true
        }
        for (i, name) in names.enumerated() {
            tab(app, name)
            if i == 1 {
                let field = app.descendants(matching: .any)["prompt"].firstMatch
                field.tap()
                field.typeText(comparePrompt)
                app.buttons["done"].firstMatch.tap()
            }
            sleep(1)
            shot("\(language)-\(i + 2)-\(name)")
            try app.performAccessibilityAudit(for: [.contrast, .elementDetection, .hitRegion, .sufficientElementDescription, .trait]) { issue in
                print("AUDIT", name, issue.compactDescription, issue.element?.label ?? "-"); return true
            }
        }
    }

    func testEnglishDark() throws {
        try walk(language: "en", theme: "dark", names: ["Savings", "Compare", "History", "Settings"], prompt: "Compare renting and buying a home for a young family",
                 comparePrompt: "Summarize this meeting in five bullet points", again: "Ask again")
    }

    func testPortugueseLight() throws {
        try walk(language: "pt", theme: "light", names: ["Poupança", "Comparar", "Histórico", "Definições"], prompt: "Lista 5 jantares rápidos com ovos",
                 comparePrompt: "Resume esta reunião em cinco pontos", again: "Perguntar de novo")
    }

    func testRepeatComesFromTheCacheAndKeysCanBeManaged() {
        let app = launch(["-language", "en", "-example"])
        app.buttons["List 5 quick dinners with eggs"].tap()
        let again = app.buttons["Ask again"]
        XCTAssertTrue(again.waitForExistence(timeout: 15))
        again.tap()
        XCTAssertTrue(app.staticTexts["From the cache, free"].waitForExistence(timeout: 5))

        app.buttons["leave-example"].tap()
        XCTAssertTrue(app.buttons["start-example"].waitForExistence(timeout: 5))
        shot("en-9-setup")
        tab(app, "Settings")
        app.buttons["provider-groq"].tap()
        let key = app.secureTextFields["key"]
        XCTAssertTrue(key.waitForExistence(timeout: 5))
        shot("en-8-key")
        key.tap()
        key.typeText("not-a-real-key")
        app.buttons["Allow and save"].tap()
        XCTAssertTrue(app.buttons["Groq, Key added"].waitForExistence(timeout: 5))
        app.buttons["provider-groq"].tap()
        app.buttons["Remove key"].tap()
        XCTAssertTrue(app.buttons["Groq, Add, free plan"].waitForExistence(timeout: 5))
    }
}
