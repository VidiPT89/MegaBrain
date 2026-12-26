import CryptoKit
import Foundation

enum Tier: String, Codable, Sendable {
    case local, mid, premium
}

struct ChatTurn: Codable, Equatable, Sendable {
    enum Role: String, Codable, Sendable { case user, assistant }
    var role: Role
    var text: String
}

enum Provider: String, Codable, CaseIterable, Identifiable, Sendable {
    case device, groq, gemini, openai, anthropic

    var id: String { rawValue }
    static let cloud: [Provider] = [.groq, .gemini, .openai, .anthropic]

    var name: String {
        switch self {
        case .device: "Apple Intelligence"
        case .groq: "Groq"
        case .gemini: "Gemini"
        case .openai: "OpenAI"
        case .anthropic: "Anthropic"
        }
    }

    var defaultModel: String {
        switch self {
        case .device: "on-device"
        case .groq: "openai/gpt-oss-20b"
        case .gemini: "gemini-3.8-flash"
        case .openai: "gpt-6.2-sol"
        case .anthropic: "claude-sonnet-5-6"
        }
    }

    /// Where a person creates a key. Groq and Gemini have a free tier.
    var keyPage: URL? {
        switch self {
        case .device: nil
        case .groq: URL(string: "https://console.groq.com/keys")
        case .gemini: URL(string: "https://aistudio.google.com/apikey")
        case .openai: URL(string: "https://platform.openai.com/api-keys")
        case .anthropic: URL(string: "https://platform.claude.com/settings/keys")
        }
    }

    var hasFreeTier: Bool { self == .groq || self == .gemini }
}

/// Decides how capable a model has to be, without calling any. Same rules as `src/core.ts`.
enum Router {
    // Word starts, without accents: "analis" matches analisa/análise.
    private static let complex = #"\b(arquitet|architect|refactor|refator|design|porque|por que|why|compar|analis|analy|estrateg|strateg|trade-?off|debug|optimi[sz]|otimiz|prove|demonstra)"#
    private static let simple = #"\b(traduz|translat|resum[eao]|summar|formata|format|lista|list|converte|convert|corrige ortografia|fix spelling)"#
    private static let code = #"```|\bfunction\b.*\(|\bconst \w+ ?=|\bclass \w+ ?[({:]|\bdef \w+\(|(?m)^\s*import .+"#

    static func estimateTokens(_ text: String) -> Int { (text.utf16.count + 3) / 4 }

    static func tier(for prompt: String) -> Tier {
        let text = prompt.lowercased().folding(options: .diacriticInsensitive, locale: Locale(identifier: "en_US_POSIX"))
        let words = text.split(whereSeparator: \.isWhitespace).count
        func has(_ pattern: String, in value: String) -> Bool { value.range(of: pattern, options: .regularExpression) != nil }
        let hasCode = has(code, in: prompt)
        if has(simple, in: text), words < 60, !hasCode { return .local }
        if has(complex, in: text) || hasCode || words > 200 { return .premium }
        return words < 40 ? .local : .mid
    }

    static func tier(for turns: [ChatTurn]) -> Tier {
        if estimateTokens(turns.map(\.text).joined(separator: "\n")) > 4000 { return .premium }
        let tier = tier(for: turns.last?.text ?? "")
        return tier == .local && turns.count > 1 ? .mid : tier
    }

    /// Cheapest capable provider first; the others follow in case it fails.
    static func order(for tier: Tier) -> [Provider] {
        switch tier {
        case .local: [.device, .groq, .gemini, .openai, .anthropic]
        case .mid: [.groq, .gemini, .openai, .anthropic, .device]
        case .premium: [.openai, .anthropic, .gemini, .groq, .device]
        }
    }

    /// Two questions share an answer only when the whole conversation and the chosen route are the same.
    static func cacheKey(turns: [ChatTurn], route: String) -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let data = (try? encoder.encode(turns)) ?? Data()
        return SHA256.hash(data: Data(route.utf8) + [0] + data).map { String(format: "%02x", $0) }.joined()
    }
}
