import AppIntents
import SwiftUI

@main
struct MegaBrainApp: App {
    @State private var app = AppModel.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .tint(.action)
                .environment(\.locale, Locale(identifier: app.language == .pt ? "pt_PT" : "en_US"))
                .preferredColorScheme(app.appearance == .system ? nil : app.appearance == .dark ? .dark : .light)
        }
    }
}

struct RootView: View {
    enum Screen: Hashable { case ask, savings, compare, history, settings }

    @Environment(AppModel.self) private var app
    @State private var screen = Screen.ask

    var body: some View {
        TabView(selection: $screen) {
            Tab(app.t("Ask", "Perguntar"), systemImage: "bubble.left.and.text.bubble.right", value: .ask) {
                AskView(openSettings: { screen = .settings })
            }
            Tab(app.t("Savings", "Poupança"), systemImage: "chart.bar.fill", value: .savings) { SavingsView() }
            Tab(app.t("Compare", "Comparar"), systemImage: "scalemass", value: .compare) { CompareView() }
            Tab(app.t("History", "Histórico"), systemImage: "clock", value: .history) { HistoryView(openAsk: { screen = .ask }) }
            Tab(app.t("Settings", "Definições"), systemImage: "gearshape", value: .settings) { SettingsView() }
        }
    }
}

/// "Ask MegaBrain" in Shortcuts and Siri, with the same routing, cache and savings.
struct AskIntent: AppIntent {
    static let title: LocalizedStringResource = "Ask MegaBrain"
    static let description = IntentDescription("Answers with the cheapest model that can handle the question.")

    @Parameter(title: "Question") var question: String

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let app = AppModel.shared
        app.newConversation()
        do {
            let entry = try await app.ask(question)
            return .result(value: entry.answer, dialog: "\(entry.answer)")
        } catch let error as AskError {
            throw IntentFailure(message: app.message(for: error))
        }
    }

    struct IntentFailure: Error, CustomLocalizedStringResourceConvertible {
        let message: String
        var localizedStringResource: LocalizedStringResource { "\(message)" }
    }
}

struct MegaBrainShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AskIntent(), phrases: ["Ask \(.applicationName)"], shortTitle: "Ask", systemImageName: "brain")
    }
}
