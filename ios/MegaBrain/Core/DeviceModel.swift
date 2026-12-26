import Foundation
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Apple's language model, which runs on the device: free and private.
protocol DeviceAnswering: Sendable {
    var state: DeviceModel.State { get }
    func ask(turns: [ChatTurn], onText: @MainActor (String) -> Void) async throws -> Completion
}

struct DeviceModel: DeviceAnswering {
    enum State: Sendable { case ready, off, downloading, unsupported }

    /// Longer conversations do not fit in the on-device model.
    static let maxTokens = 2500

    var state: State {
        #if targetEnvironment(simulator)
        return .unsupported // The simulator says the model is ready, but every answer fails.
        #else
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available: return .ready
            case .unavailable(.appleIntelligenceNotEnabled): return .off
            case .unavailable(.modelNotReady): return .downloading
            case .unavailable: return .unsupported
            }
        }
        #endif
        return .unsupported
        #endif
    }

    func ask(turns: [ChatTurn], onText: @MainActor (String) -> Void) async throws -> Completion {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let earlier = turns.dropLast().map { ($0.role == .user ? "User: " : "Assistant: ") + $0.text }.joined(separator: "\n")
            let question = turns.last?.text ?? ""
            let prompt = earlier.isEmpty ? question : "Conversation so far:\n\(earlier)\n\nReply to this message:\n\(question)"
            let session = LanguageModelSession(instructions: "Answer clearly and briefly, in the language of the question.")
            var shown = ""
            do {
                for try await snapshot in session.streamResponse(to: prompt) {
                    let text = snapshot.content
                    if text.hasPrefix(shown) { await onText(String(text.dropFirst(shown.count))) }
                    shown = text
                }
            } catch {
                if Task.isCancelled { throw CancellationError() }
                throw AskError.device
            }
            if Task.isCancelled { throw CancellationError() }
            guard !shown.isEmpty else { throw AskError.device }
            let usage = Usage(input: Router.estimateTokens(prompt), output: Router.estimateTokens(shown))
            return Completion(text: shown, usage: usage, finished: true)
        }
        #endif
        throw AskError.device
    }
}
