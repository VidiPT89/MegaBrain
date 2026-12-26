import Foundation

struct Completion: Equatable, Sendable {
    var text = ""
    var usage: Usage?
    /// False when the answer was cut short, so it is never reused.
    var finished = false
}

enum AskError: Error, Equatable {
    case noProvider
    case http(Provider, Int)
    case unreachable(Provider)
    case device
    case empty(Provider)
}

/// Reads the event streams of both API formats.
struct StreamParser {
    private(set) var completion = Completion()

    /// Returns the new piece of text in the line, if any.
    mutating func consume(_ line: String) -> String? {
        guard line.hasPrefix("data:") else { return nil }
        let payload = line.dropFirst(5).trimmingCharacters(in: .whitespaces)
        guard let event = try? JSONSerialization.jsonObject(with: Data(payload.utf8)) as? [String: Any] else { return nil }
        let piece = event["type"] is String ? anthropic(event) : openAI(event)
        if let piece { completion.text += piece }
        return piece
    }

    private mutating func openAI(_ event: [String: Any]) -> String? {
        if let usage = event["usage"] as? [String: Any] {
            let details = usage["prompt_tokens_details"] as? [String: Any]
            completion.usage = Usage(
                input: usage["prompt_tokens"] as? Int ?? 0,
                output: usage["completion_tokens"] as? Int ?? 0,
                cacheRead: details?["cached_tokens"] as? Int ?? 0)
        }
        guard let choice = (event["choices"] as? [[String: Any]])?.first else { return nil }
        if choice["finish_reason"] as? String == "stop" { completion.finished = true }
        return (choice["delta"] as? [String: Any])?["content"] as? String
    }

    private mutating func anthropic(_ event: [String: Any]) -> String? {
        switch event["type"] as? String {
        case "message_start":
            let usage = (event["message"] as? [String: Any])?["usage"] as? [String: Any]
            let cached = usage?["cache_read_input_tokens"] as? Int ?? 0
            completion.usage = Usage(input: (usage?["input_tokens"] as? Int ?? 0) + cached, output: 0, cacheRead: cached)
        case "message_delta":
            completion.usage?.output = (event["usage"] as? [String: Any])?["output_tokens"] as? Int ?? 0
            if (event["delta"] as? [String: Any])?["stop_reason"] as? String == "end_turn" { completion.finished = true }
        case "content_block_delta":
            return (event["delta"] as? [String: Any])?["text"] as? String
        default: break
        }
        return nil
    }
}

/// Talks straight to the provider, with the person's own key. There is no server in between.
struct CloudClient: Sendable {
    var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 60
        config.urlCache = nil
        config.httpCookieStorage = nil
        return URLSession(configuration: config)
    }()

    static func request(_ provider: Provider, model: String, key: String, turns: [ChatTurn]) -> URLRequest? {
        let base: String
        switch provider {
        case .device: return nil
        case .groq: base = "https://api.groq.com/openai/v1/chat/completions"
        case .gemini: base = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
        case .openai: base = "https://api.openai.com/v1/chat/completions"
        case .anthropic: base = "https://api.anthropic.com/v1/messages"
        }
        guard let url = URL(string: base) else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var body: [String: Any] = [
            "model": model,
            "stream": true,
            "messages": turns.map { ["role": $0.role.rawValue, "content": $0.text] },
        ]
        if provider == .anthropic {
            request.setValue(key, forHTTPHeaderField: "x-api-key")
            request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
            body["max_tokens"] = 8192
        } else {
            request.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
            body["stream_options"] = ["include_usage": true]
        }
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return request
    }

    func ask(_ provider: Provider, model: String, key: String, turns: [ChatTurn], onText: @MainActor (String) -> Void) async throws -> Completion {
        guard let request = Self.request(provider, model: model, key: key, turns: turns) else { throw AskError.noProvider }
        var parser = StreamParser()
        do {
            let (bytes, response) = try await session.bytes(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard status == 200 else { throw AskError.http(provider, status) }
            for try await line in bytes.lines {
                if let piece = parser.consume(line) { await onText(piece) }
            }
        } catch let error as AskError {
            throw error
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw AskError.unreachable(provider)
        }
        guard !parser.completion.text.isEmpty else { throw AskError.empty(provider) }
        return parser.completion
    }
}
