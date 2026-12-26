import Foundation

struct Usage: Codable, Equatable, Sendable {
    var input: Int
    var output: Int
    var cacheRead = 0
}

struct ModelPrice: Identifiable, Sendable {
    let id: String
    let label: String
    let provider: Provider
    /// US dollars per million tokens.
    let input: Double
    let output: Double
    var cached: Double?
}

/// List prices, the same as in `src/core.ts`. Used only for estimates.
enum Prices {
    static let all: [ModelPrice] = [
        .init(id: "on-device", label: "Apple Intelligence", provider: .device, input: 0, output: 0),
        .init(id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", provider: .groq, input: 0.17, output: 0.36),
        .init(id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", provider: .groq, input: 0.33, output: 0.71),
        .init(id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", provider: .gemini, input: 1.5, output: 7.5),
        .init(id: "gpt-6-luna", label: "GPT-6 Luna", provider: .openai, input: 0.1, output: 0.5, cached: 0.01),
        .init(id: "gpt-6.1-terra", label: "GPT-6.1 Terra", provider: .openai, input: 1, output: 5, cached: 0.05),
        .init(id: "gpt-6.2-sol", label: "GPT-6.2 Sol", provider: .openai, input: 2, output: 10, cached: 0.1),
        .init(id: "gpt-6.3-astra", label: "GPT-6.3 Astra", provider: .openai, input: 8, output: 40, cached: 0.4),
        .init(id: "claude-haiku-5-5", label: "Claude Haiku 5.5", provider: .anthropic, input: 0.1, output: 0.5, cached: 0.01),
        .init(id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", provider: .anthropic, input: 2, output: 10, cached: 0.1),
        .init(id: "claude-opus-5-6", label: "Claude Opus 5.6", provider: .anthropic, input: 4, output: 20, cached: 0.2),
    ]

    static func models(of provider: Provider) -> [ModelPrice] { all.filter { $0.provider == provider } }
    static func label(for model: String) -> String { all.first { $0.id == model }?.label ?? model }

    /// nil when the price is unknown: never invent a value.
    static func cost(_ model: String, _ usage: Usage) -> Double? {
        guard let price = all.first(where: { $0.id == model }) else { return nil }
        // Haiku 5.5 costs five times more above 100 thousand input tokens.
        let factor: Double = model == "claude-haiku-5-5" && usage.input > 100_000 ? 5 : 1
        let fresh = Double(max(0, usage.input - usage.cacheRead)) * price.input
        let cached = Double(usage.cacheRead) * (price.cached ?? price.input)
        return factor * (fresh + cached + Double(usage.output) * price.output) / 1_000_000
    }
}
