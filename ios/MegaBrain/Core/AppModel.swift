import Foundation
import Observation

enum Language: String, CaseIterable, Sendable { case en, pt }
enum Appearance: String, CaseIterable, Sendable { case system, light, dark }

@MainActor
@Observable
final class AppModel {
    static let shared = AppModel.launch()

    private(set) var entries: [Entry]
    private(set) var keys: Set<Provider> = []
    private(set) var isExample = false

    /// The conversation on screen.
    private(set) var conversation = UUID()
    private(set) var pending: Pending?
    private(set) var failure: Failure?

    var language: Language { didSet { defaults.set(language.rawValue, forKey: "language") } }
    var appearance: Appearance { didSet { defaults.set(appearance.rawValue, forKey: "appearance") } }
    /// "auto", or a provider that answers everything.
    var route: String { didSet { defaults.set(route, forKey: "route") } }
    /// What the savings are compared with.
    var baselineModel: String { didSet { defaults.set(baselineModel, forKey: "baseline") } }
    private var models: [String: String] { didSet { defaults.set(models, forKey: "models") } }

    struct Pending: Equatable { var question: String; var answer = ""; var provider: Provider? }
    struct Failure: Equatable { var question: String; var error: AskError }

    private let defaults: UserDefaults
    private var file: HistoryFile
    private let secrets: any KeyStoring
    private let client: CloudClient
    private let device: any DeviceAnswering
    private var task: Task<Void, Never>?

    init(defaults: UserDefaults = .standard, file: HistoryFile = .standard, secrets: any KeyStoring = Keychain(),
         client: CloudClient = CloudClient(), device: any DeviceAnswering = DeviceModel()) {
        self.defaults = defaults
        self.file = file
        self.secrets = secrets
        self.client = client
        self.device = device
        entries = file.load()
        language = Language(rawValue: defaults.string(forKey: "language") ?? "") ?? .en
        appearance = Appearance(rawValue: defaults.string(forKey: "appearance") ?? "") ?? .system
        route = defaults.string(forKey: "route") ?? "auto"
        baselineModel = defaults.string(forKey: "baseline") ?? "gpt-6.2-sol"
        models = defaults.dictionary(forKey: "models") as? [String: String] ?? [:]
        keys = Set(Provider.cloud.filter { secrets.key(for: $0) != nil })
    }

    private static func launch() -> AppModel {
        let model = AppModel()
        if ProcessInfo.processInfo.arguments.contains("-example") { model.startExample() }
        return model
    }

    func t(_ en: String, _ pt: String) -> String { language == .pt ? pt : en }

    // MARK: Providers

    var deviceState: DeviceModel.State { device.state }

    func isAvailable(_ provider: Provider) -> Bool {
        provider == .device ? device.state == .ready : keys.contains(provider)
    }

    var canAnswer: Bool { isExample || Provider.allCases.contains(where: isAvailable) }

    func model(for provider: Provider) -> String { models[provider.rawValue] ?? provider.defaultModel }
    func setModel(_ model: String, for provider: Provider) { models[provider.rawValue] = model }

    func setKey(_ key: String?, for provider: Provider) {
        let clean = key?.trimmingCharacters(in: .whitespacesAndNewlines)
        secrets.set(clean?.isEmpty == false ? clean : nil, for: provider)
        if secrets.key(for: provider) != nil { keys.insert(provider) } else { keys.remove(provider) }
        if !keys.contains(provider), route == provider.rawValue { route = "auto" }
    }

    /// Who would get these messages, best choice first.
    func candidates(for turns: [ChatTurn]) -> [Provider] {
        if route != "auto", let fixed = Provider(rawValue: route) { return isAvailable(fixed) ? [fixed] : [] }
        let fits = Router.estimateTokens(turns.map(\.text).joined()) <= DeviceModel.maxTokens
        return Router.order(for: Router.tier(for: turns)).filter { isAvailable($0) && ($0 != .device || fits) }
    }

    // MARK: Asking

    var thread: [Entry] { entries.filter { $0.conversation == conversation } }

    private func turns(asking question: String) -> [ChatTurn] {
        thread.flatMap { [ChatTurn(role: .user, text: $0.question), ChatTurn(role: .assistant, text: $0.answer)] }
            + [ChatTurn(role: .user, text: question)]
    }

    func send(_ text: String, fresh: Bool = false) {
        let question = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !question.isEmpty, task == nil else { return }
        task = Task {
            _ = try? await ask(question, fresh: fresh)
            task = nil
        }
    }

    func stop() { task?.cancel() }

    @discardableResult
    func ask(_ question: String, fresh: Bool = false) async throws -> Entry {
        failure = nil
        let started = Date()
        let conversation = conversation // It may change while the answer arrives.
        let turns = turns(asking: question)
        let key = Router.cacheKey(turns: turns, route: route)
        let tier = Router.tier(for: turns)

        let monthAgo = started.addingTimeInterval(-30 * 86_400)
        if !fresh, let hit = entries.last(where: { $0.key == key && $0.reusable && !$0.cached && $0.date > monthAgo }) {
            var entry = hit
            entry.id = UUID()
            entry.conversation = conversation
            entry.date = started
            entry.cached = true
            entry.cost = 0
            entry.baseline = Prices.cost(baselineModel, hit.usage)
            entry.seconds = Date().timeIntervalSince(started)
            return add(entry)
        }

        pending = Pending(question: question)
        defer { pending = nil }
        var error = AskError.noProvider
        for provider in isExample ? [Examples.provider(for: tier)] : candidates(for: turns) {
            pending?.provider = provider
            pending?.answer = ""
            let model = model(for: provider)
            do {
                let done = try await answer(provider, model: model, turns: turns)
                let usage = done.usage ?? estimate(turns, done.text)
                return add(Entry(
                    conversation: conversation, date: started, question: question, answer: done.text, provider: provider, model: model,
                    tier: tier, usage: usage, seconds: Date().timeIntervalSince(started), cost: Prices.cost(model, usage),
                    baseline: Prices.cost(baselineModel, usage), key: key, reusable: done.finished))
            } catch is CancellationError {
                // Keep what already arrived, but never reuse it.
                let text = pending?.answer ?? ""
                guard !text.isEmpty else { throw CancellationError() }
                let usage = estimate(turns, text)
                return add(Entry(
                    conversation: conversation, date: started, question: question, answer: text, provider: provider, model: model,
                    tier: tier, usage: usage, seconds: Date().timeIntervalSince(started), cost: Prices.cost(model, usage),
                    baseline: Prices.cost(baselineModel, usage), key: key, reusable: false))
            } catch let failed as AskError {
                error = failed // The next provider gets a chance.
            }
        }
        failure = Failure(question: question, error: error)
        throw error
    }

    private func answer(_ provider: Provider, model: String, turns: [ChatTurn]) async throws -> Completion {
        let show: @MainActor (String) -> Void = { [weak self] in self?.pending?.answer += $0 }
        if isExample { return try await Examples.answer(turns, language: language, onText: show) }
        if provider == .device { return try await device.ask(turns: turns, onText: show) }
        guard let key = secrets.key(for: provider) else { throw AskError.noProvider }
        return try await client.ask(provider, model: model, key: key, turns: turns, onText: show)
    }

    private func estimate(_ turns: [ChatTurn], _ answer: String) -> Usage {
        Usage(input: Router.estimateTokens(turns.map(\.text).joined(separator: "\n")), output: Router.estimateTokens(answer))
    }

    @discardableResult
    private func add(_ entry: Entry) -> Entry {
        entries.append(entry)
        if entries.count > HistoryFile.limit { entries.removeFirst(entries.count - HistoryFile.limit) }
        file.save(entries)
        return entry
    }

    func newConversation() {
        stop()
        failure = nil
        conversation = UUID()
    }

    func open(_ entry: Entry) {
        stop()
        failure = nil
        conversation = entry.conversation
    }

    func dismissFailure() { failure = nil }

    // MARK: History

    func delete(_ entry: Entry) {
        entries.removeAll { $0.id == entry.id }
        file.save(entries)
    }

    func deleteHistory() {
        newConversation()
        entries = []
        file.delete()
    }

    func deleteEverything() {
        if isExample { endExample() }
        deleteHistory()
        for provider in Provider.cloud { setKey(nil, for: provider) }
        for name in ["language", "appearance", "route", "baseline", "models"] { defaults.removeObject(forKey: name) }
        (language, appearance, route, baselineModel, models) = (.en, .system, "auto", "gpt-6.2-sol", [:])
    }

    // MARK: Example

    /// Shows the app with made-up data. Nothing is sent, and the real history is not touched.
    func startExample() {
        newConversation()
        isExample = true
        file = HistoryFile(url: nil)
        entries = Examples.history(language: language, baseline: baselineModel)
    }

    func endExample() {
        newConversation()
        isExample = false
        file = .standard
        entries = file.load()
    }
}
