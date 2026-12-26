import Foundation
import Testing
@testable import MegaBrain

final class MemoryKeys: KeyStoring, @unchecked Sendable {
    var keys: [Provider: String] = [:]
    func key(for provider: Provider) -> String? { keys[provider] }
    func set(_ key: String?, for provider: Provider) { keys[provider] = key }
}

struct FakeDevice: DeviceAnswering {
    var state = DeviceModel.State.ready
    var fails = false
    func ask(turns: [ChatTurn], onText: @MainActor (String) -> Void) async throws -> Completion {
        if fails { throw AskError.device }
        await onText("local")
        return Completion(text: "local", usage: Usage(input: 10, output: 5), finished: true)
    }
}

final class StubServer: URLProtocol {
    nonisolated(unsafe) static var responses: [String: (Int, String)] = [:]
    nonisolated(unsafe) static var hosts: [String] = []
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        let host = request.url!.host()!
        Self.hosts.append(host)
        let (status, body) = Self.responses[host] ?? (500, "")
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
}

let groq = """
data: {"choices":[{"delta":{"content":"Lis"}}]}

data: {"choices":[{"delta":{"content":"boa"},"finish_reason":"stop"}]}

data: {"choices":[],"usage":{"prompt_tokens":1000,"completion_tokens":1000,"prompt_tokens_details":{"cached_tokens":0}}}

data: [DONE]

"""

@Suite struct RoutingTests {
    @Test(arguments: [
        ("traduz bom dia", Tier.local), ("Análise da estratégia da empresa", .premium), ("why is the sky blue", .premium),
        ("capital de Portugal?", .local), ("func: ```let a = 1```", .premium), (String(repeating: "palavra ", count: 60), .mid),
        ("import numpy as np", .premium),
    ])
    func tier(prompt: String, expected: Tier) { #expect(Router.tier(for: prompt) == expected) }

    @Test func followUpsNeverUseTheSmallestModel() {
        let turns = [ChatTurn(role: .user, text: "olá"), ChatTurn(role: .assistant, text: "olá"), ChatTurn(role: .user, text: "sim")]
        #expect(Router.tier(for: turns) == .mid)
        #expect(Router.tier(for: [ChatTurn(role: .user, text: String(repeating: "a", count: 20_000))]) == .premium)
    }

    @Test func differentRequestsNeverShareAKey() {
        let a = [ChatTurn(role: .user, text: "converte euros para dólares")]
        let b = [ChatTurn(role: .user, text: "converte dólares para euros")]
        #expect(Router.cacheKey(turns: a, route: "auto") == Router.cacheKey(turns: a, route: "auto"))
        #expect(Router.cacheKey(turns: a, route: "auto") != Router.cacheKey(turns: b, route: "auto"))
        #expect(Router.cacheKey(turns: a, route: "auto") != Router.cacheKey(turns: a, route: "groq"))
    }

    @Test func costs() {
        #expect(Prices.cost("gpt-6.2-sol", Usage(input: 1_000_000, output: 1_000_000)) == 12)
        #expect(Prices.cost("claude-sonnet-5-6", Usage(input: 1_000_000, output: 0, cacheRead: 1_000_000)) == 0.1)
        #expect(Prices.cost("unknown", Usage(input: 1, output: 1)) == nil)
        for provider in Provider.allCases { #expect(Prices.models(of: provider).contains { $0.id == provider.defaultModel }) }
    }

    @Test func readsAnthropicStreams() {
        var parser = StreamParser()
        for line in [
            #"data: {"type":"message_start","message":{"usage":{"input_tokens":10,"cache_read_input_tokens":90}}}"#,
            #"data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Olá"}}"#,
            #"data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":7}}"#,
        ] { _ = parser.consume(line) }
        #expect(parser.completion == Completion(text: "Olá", usage: Usage(input: 100, output: 7, cacheRead: 90), finished: false))
    }

    @Test func keysTravelOnlyInHeaders() throws {
        for provider in Provider.cloud {
            let request = try #require(CloudClient.request(provider, model: "m", key: "SECRET", turns: []))
            #expect(request.url?.scheme == "https")
            #expect(request.url?.absoluteString.contains("SECRET") == false)
            #expect(String(data: request.httpBody ?? Data(), encoding: .utf8)?.contains("SECRET") == false)
        }
    }
}

@MainActor
@Suite(.serialized) struct AppModelTests {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    let secrets = MemoryKeys()

    init() {
        StubServer.hosts = []
        StubServer.responses = ["api.groq.com": (200, groq)]
    }

    func make(device: FakeDevice = FakeDevice()) -> AppModel {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubServer.self]
        return AppModel(defaults: UserDefaults(suiteName: folder.lastPathComponent)!, file: HistoryFile(url: folder.appending(path: "history.json")),
                        secrets: secrets, client: CloudClient(session: URLSession(configuration: config)), device: device)
    }

    @Test func simpleQuestionsStayOnTheDevice() async throws {
        secrets.keys[.groq] = "k"
        let entry = try await make().ask("capital de Portugal?")
        #expect(entry.provider == .device)
        #expect(entry.cost == 0)
        #expect(StubServer.hosts.isEmpty)
    }

    @Test func aFailureMovesOnToTheNextProvider() async throws {
        secrets.keys = [.groq: "k", .openai: "k"]
        StubServer.responses["api.openai.com"] = (429, "")
        let entry = try await make().ask("compara A e B")
        #expect(StubServer.hosts == ["api.openai.com", "api.groq.com"])
        #expect(entry.answer == "Lisboa")
        #expect(entry.usage == Usage(input: 1000, output: 1000))
        #expect(abs(entry.saved - (0.012 - 0.00053)) < 1e-9)
    }

    @Test func repeatsComeFromTheCacheUnlessAskedFresh() async throws {
        let app = make(device: FakeDevice(state: .unsupported))
        app.setKey(" k \n", for: .groq)
        #expect(secrets.keys[.groq] == "k")
        try await app.ask("olá")
        app.newConversation()
        let hit = try await app.ask("olá")
        #expect(hit.cached && hit.cost == 0 && hit.answer == "Lisboa")
        #expect(StubServer.hosts.count == 1)
        app.newConversation()
        #expect(try await app.ask("olá", fresh: true).cached == false)
        // In the same conversation it is a different request, because the context changed.
        #expect(try await app.ask("olá").cached == false)
    }

    @Test func onDeviceOnlyNeverSendsAnything() async {
        secrets.keys[.groq] = "k"
        let app = make(device: FakeDevice(fails: true))
        app.route = Provider.device.rawValue
        await #expect(throws: AskError.device) { try await app.ask("compara A e B") }
        #expect(StubServer.hosts.isEmpty)
        #expect(app.failure?.question == "compara A e B")
        #expect(app.entries.isEmpty)
    }

    @Test func nothingToAnswerWith() async {
        await #expect(throws: AskError.noProvider) { try await make(device: FakeDevice(state: .off)).ask("olá") }
    }

    @Test func historySurvivesARestartAndCanBeDeleted() async throws {
        let app = make()
        try await app.ask("olá")
        #expect(make().entries == app.entries)
        app.setKey("k", for: .groq)
        app.deleteEverything()
        #expect(secrets.keys.isEmpty)
        #expect(make().entries.isEmpty)
        #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path()).isEmpty)
    }

    @Test func aDamagedFileIsKeptAside() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data("{x".utf8).write(to: folder.appending(path: "history.json"))
        #expect(make().entries.isEmpty)
        #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path()).first?.hasPrefix("history.damaged-") == true)
    }

    @Test func theExampleNeverTouchesRealData() async throws {
        let app = make()
        let real = try await app.ask("olá")
        app.startExample()
        #expect(app.entries.count > 20)
        try await app.ask(Examples.prompts(.en)[0])
        #expect(make().entries == [real])
        app.deleteHistory()
        #expect(make().entries == [real])
        #expect(StubServer.hosts.isEmpty)
    }
}
