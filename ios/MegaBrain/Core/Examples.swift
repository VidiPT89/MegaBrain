import Foundation

/// Made-up questions and answers, so anyone can see how the app works before adding a key.
enum Examples {
    static func prompts(_ language: Language) -> [String] {
        language == .pt
            ? ["Traduz para inglês: até já", "Compara guardar dinheiro num depósito e em certificados de aforro", "Lista 5 jantares rápidos com ovos"]
            : ["Translate to Portuguese: see you soon", "Compare renting and buying a home for a young family", "List 5 quick dinners with eggs"]
    }

    private static func answers(_ language: Language) -> [String] {
        language == .pt
            ? ["**See you soon.** Entre amigos também se diz *see you in a bit*.",
               "**Depósito a prazo**\nTaxa fixa e prazo certo. Se levantares antes, podes perder os juros.\n\n**Certificados de aforro**\nA taxa muda com o mercado e os juros somam-se ao capital. Há um tempo mínimo antes de poderes resgatar.\n\nPara dinheiro de emergência, o mais importante é poderes levantá-lo depressa. Confirma as taxas atuais antes de decidires.",
               "1. Omelete de queijo e espinafres\n2. Shakshuka com pão\n3. Arroz frito com ovo\n4. Tortilha de batata\n5. Ovos mexidos com cogumelos"]
            : ["**Até já.** For a later meeting, *até breve* is also common.",
               "**Renting**\nEasier to move, and repairs are not your problem. The rent can go up and you do not build ownership.\n\n**Buying**\nYou build ownership and can change the home. It needs savings up front, and moving costs more.\n\nA useful rule: if you may move within five years, renting is often the safer choice. Check current rates in your area before you decide.",
               "1. Cheese and spinach omelette\n2. Shakshuka with bread\n3. Egg fried rice\n4. Potato tortilla\n5. Scrambled eggs with mushrooms"]
    }

    static func provider(for tier: Tier) -> Provider {
        switch tier {
        case .local: .device
        case .mid: .groq
        case .premium: .anthropic
        }
    }

    static func answer(_ turns: [ChatTurn], language: Language, onText: @MainActor (String) -> Void) async throws -> Completion {
        let question = turns.last?.text ?? ""
        let known = Language.allCases.lazy.compactMap { lang in prompts(lang).firstIndex(of: question).map { answers(lang)[$0] } }.first
        let text = known ?? (language == .pt
            ? "Esta é uma resposta de exemplo. Para respostas a sério, sai do exemplo e liga o Apple Intelligence ou adiciona uma chave nas Definições."
            : "This is an example answer. For real ones, leave the example and turn on Apple Intelligence or add a key in Settings.")
        for (i, word) in text.split(separator: " ", omittingEmptySubsequences: false).enumerated() {
            try await Task.sleep(for: .milliseconds(18))
            await onText((i == 0 ? "" : " ") + word)
        }
        return Completion(text: text, usage: Usage(input: Router.estimateTokens(question) + 12, output: Router.estimateTokens(text)), finished: true)
    }

    static func history(language: Language, baseline: String) -> [Entry] {
        let prompts = prompts(language), answers = answers(language)
        let requests = [3, 5, 2, 6, 4, 7, 5, 8, 4, 6, 9, 5, 7, 8]
        return requests.enumerated().flatMap { day, count in
            (0..<count).map { n in
                let i = (day + n) % 3
                let cached = n % 3 == 2
                let tier = Router.tier(for: prompts[i])
                let provider = n % 5 == 4 ? .groq : provider(for: tier)
                let usage = Usage(input: 900 + 310 * i, output: 420 + 260 * ((day + n) % 4))
                let date = Calendar.current.date(byAdding: .day, value: day - requests.count + 1, to: .now)!.addingTimeInterval(Double(n - count) * 700)
                return Entry(
                    conversation: UUID(), date: date, question: prompts[i], answer: answers[i], provider: provider, model: provider.defaultModel,
                    tier: tier, usage: usage, cached: cached, seconds: cached ? 0.01 : 1.4 + Double(i) / 2,
                    cost: cached ? 0 : Prices.cost(provider.defaultModel, usage), baseline: Prices.cost(baseline, usage),
                    key: "example-\(day)-\(n)", reusable: true)
            }
        }
    }
}
