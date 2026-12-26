import SwiftUI

/// What a text would cost on each model, before sending it to any.
struct CompareView: View {
    @Environment(AppModel.self) private var app
    @State private var text = ""
    @State private var answerWords = 200
    @State private var times = 1000
    @FocusState private var typing: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ExampleBanner()
                Page {
                    Text(app.t("Paste a prompt to see its price on each model. It is worked out on this device and nothing is sent.", "Cola um texto e vê quanto custa em cada modelo. A conta é feita neste aparelho e nada é enviado."))
                        .foregroundStyle(Color.quiet)
                    TextField(app.t("Your prompt", "O teu texto"), text: $text, axis: .vertical)
                        .lineLimit(4...10).focused($typing).padding(16).background(Color.surface, in: .rect(cornerRadius: 16))
                        .accessibilityIdentifier("prompt")
                    pickers
                    results
                }
            }
            .background(Color.page)
            .navigationTitle(app.t("Compare", "Comparar"))
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button(app.t("Done", "Concluir")) { typing = false }.accessibilityIdentifier("done")
                }
            }
        }
    }

    private var pickers: some View {
        VStack(alignment: .leading, spacing: 8) {
            row(app.t("Expected answer", "Resposta esperada")) {
                Picker(app.t("Expected answer", "Resposta esperada"), selection: $answerWords) {
                    ForEach([50, 200, 600, 1500], id: \.self) { Text(app.t("\($0) words", "\($0) palavras")).tag($0) }
                }
            }
            row(app.t("How many times", "Quantas vezes")) {
                Picker(app.t("How many times", "Quantas vezes"), selection: $times) {
                    ForEach([1, 100, 1000, 10_000], id: \.self) { Text($0.formatted(.number.locale(app.locale))).tag($0) }
                }
            }
        }
    }

    private func row(_ title: String, @ViewBuilder picker: () -> some View) -> some View {
        HStack {
            Text(title)
            Spacer()
            picker().labelsHidden()
        }
    }

    private var usage: Usage {
        Usage(input: max(1, Router.estimateTokens(text)), output: answerWords * 4 / 3)
    }

    private var results: some View {
        let costs = Prices.all.map { ($0, (Prices.cost($0.id, usage) ?? 0) * Double(times)) }.sorted { $0.1 < $1.1 }
        let highest = costs.last?.1 ?? 1
        let tier = Router.tier(for: text)
        return VStack(alignment: .leading, spacing: 16) {
            if !text.isEmpty {
                Text(advice(tier)).font(.body.weight(.semibold)).padding(16).frame(maxWidth: .infinity, alignment: .leading)
                    .foregroundStyle(Color.ink).background(Color.amber, in: .rect(cornerRadius: 16))
            }
            ForEach(costs, id: \.0.id) { model, cost in
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(model.label).fontWeight(.semibold)
                        Spacer()
                        Text(cost == 0 ? app.t("Free", "Grátis") : app.money(cost)).monospacedDigit()
                    }
                    GeometryReader { area in
                        Capsule().fill(Color.brand).frame(width: max(cost == 0 ? 0 : 4, area.size.width * cost / highest))
                    }
                    .frame(height: 8).background(Color.surface, in: .capsule).accessibilityHidden(true)
                }
                .accessibilityElement(children: .combine)
            }
            Text(app.t("Estimates from list prices, in US dollars.", "Estimativas pelos preços de tabela, em dólares.")).font(.footnote).foregroundStyle(Color.quiet)
        }
    }

    private func advice(_ tier: Tier) -> String {
        switch tier {
        case .local: app.t("This looks simple. A small or free model should be enough.", "Isto parece simples. Um modelo pequeno ou grátis deve chegar.")
        case .mid: app.t("This is of medium difficulty. A cheap cloud model should be enough.", "Isto tem dificuldade média. Um modelo barato na nuvem deve chegar.")
        case .premium: app.t("This looks demanding. A more capable model is worth it.", "Isto parece exigente. Compensa usar um modelo mais capaz.")
        }
    }
}
