import SwiftUI

struct AskView: View {
    var openSettings: () -> Void
    @Environment(AppModel.self) private var app
    @State private var text = ""
    @FocusState private var typing: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ExampleBanner()
                if app.thread.isEmpty && app.pending == nil && app.failure == nil { welcome } else { conversation }
                composer
            }
            .background(Color.page)
            .navigationTitle(app.t("Ask", "Perguntar"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(app.t("New conversation", "Nova conversa"), systemImage: "square.and.pencil") { app.newConversation() }
                        .disabled(app.thread.isEmpty && app.pending == nil)
                }
            }
        }
    }

    private var welcome: some View {
        Page {
            Logo(size: 88)
            Text(app.t("Every question goes to the cheapest model that can answer it", "Cada pergunta vai para o modelo mais barato que sabe responder"))
                .font(.headline(.largeTitle)).fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            if app.canAnswer {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(Examples.prompts(app.language), id: \.self) { prompt in
                        Button { app.send(prompt) } label: {
                            Text(prompt).multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .buttonStyle(QuietButton())
                    }
                }
            } else {
                setup
            }
        }
    }

    @ViewBuilder private var setup: some View {
        Text(setupMessage).foregroundStyle(Color.quiet)
        VStack(alignment: .leading, spacing: 12) {
            Button(app.t("Add a key", "Adicionar uma chave"), action: openSettings).buttonStyle(FilledButton())
            Button(app.t("Try it with example data", "Experimentar com dados de exemplo")) { app.startExample() }
                .buttonStyle(QuietButton()).accessibilityIdentifier("start-example")
        }
    }

    private var setupMessage: String {
        switch app.deviceState {
        case .off: app.t("Turn on Apple Intelligence in the Settings app for free, private answers, or add your own key.", "Liga o Apple Intelligence na app Definições do iPhone para teres respostas grátis e privadas, ou adiciona a tua chave.")
        case .downloading: app.t("Apple Intelligence is still downloading. You can wait, or add your own key.", "O Apple Intelligence ainda está a ser descarregado. Podes esperar ou adicionar a tua chave.")
        default: app.t("This device does not have Apple Intelligence, so add a key from an AI provider. Groq and Gemini have free ones.", "Este aparelho não tem Apple Intelligence, por isso adiciona uma chave de um provider de IA. A Groq e o Gemini têm chaves grátis.")
        }
    }

    private var conversation: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                ForEach(app.thread) { entry in
                    Question(text: entry.question)
                    AnswerCard(entry: entry)
                }
                if let pending = app.pending {
                    Question(text: pending.question)
                    VStack(alignment: .leading, spacing: 10) {
                        if !pending.answer.isEmpty { AnswerText(text: pending.answer) }
                        HStack(spacing: 8) {
                            ProgressView()
                            Text(pending.provider.map { app.t("\($0.name) is answering", "\($0.name) está a responder") } ?? app.t("Choosing a model", "A escolher o modelo"))
                                .font(.subheadline).foregroundStyle(Color.quiet)
                        }
                    }
                }
                if let failure = app.failure {
                    Question(text: failure.question)
                    VStack(alignment: .leading, spacing: 12) {
                        Label(app.message(for: failure.error), systemImage: "exclamationmark.triangle.fill")
                        Button(app.t("Try again", "Tentar de novo")) { app.send(failure.question) }.buttonStyle(FilledButton())
                    }
                }
            }
            .padding(20).frame(maxWidth: 760).frame(maxWidth: .infinity)
        }
        .defaultScrollAnchor(.bottom, for: .initialOffset)
        .defaultScrollAnchor(.bottom, for: .sizeChanges)
        .defaultScrollAnchor(.top, for: .alignment)
        .scrollDismissesKeyboard(.interactively)
    }

    private var composer: some View {
        VStack(spacing: 8) {
            HStack(alignment: .bottom, spacing: 10) {
                TextField(app.t("Ask anything", "Pergunta o que quiseres"), text: $text, axis: .vertical)
                    .lineLimit(1...6).focused($typing)
                    .padding(.horizontal, 16).padding(.vertical, 13)
                    .background(Color.surface, in: .rect(cornerRadius: 16))
                    .accessibilityIdentifier("question")
                if app.pending != nil {
                    round("stop.fill", app.t("Stop", "Parar")) { app.stop() }
                } else {
                    round("arrow.up", app.t("Send", "Enviar")) {
                        app.send(text)
                        text = ""
                        typing = false
                    }
                    .disabled(!canSend).opacity(canSend ? 1 : 0.45)
                }
            }
            RoutePicker()
        }
        .padding(.horizontal, 20).padding(.vertical, 10)
        .frame(maxWidth: 760).frame(maxWidth: .infinity)
        .background(Color.page)
    }

    private var canSend: Bool { app.canAnswer && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func round(_ icon: String, _ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.body.weight(.bold)).foregroundStyle(Color.ink)
                .frame(width: 48, height: 48).background(Color.brand, in: .circle)
        }
        .accessibilityLabel(label)
    }
}

/// Who answers: chosen by the app, or always the same model.
struct RoutePicker: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        @Bindable var app = app
        Menu {
            Picker(app.t("Who answers", "Quem responde"), selection: $app.route) {
                Text(app.t("Automatic, cheapest first", "Automático, o mais barato primeiro")).tag("auto")
                ForEach(Provider.allCases.filter { app.isAvailable($0) || app.isExample }) { provider in
                    Text(provider == .device ? app.t("Only on this device", "Só neste aparelho") : provider.name).tag(provider.rawValue)
                }
            }
        } label: {
            HStack(spacing: 6) {
                Image(systemName: app.route == Provider.device.rawValue ? "lock.fill" : "arrow.triangle.branch")
                Text(label)
                Image(systemName: "chevron.up.chevron.down").font(.caption)
            }
            .font(.subheadline.weight(.medium)).foregroundStyle(Color.quiet).frame(minHeight: 44)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var label: String {
        guard let provider = Provider(rawValue: app.route) else { return app.t("Automatic", "Automático") }
        return provider == .device ? app.t("Only on this device", "Só neste aparelho") : provider.name
    }
}

struct Question: View {
    var text: String
    var body: some View {
        Text(text).textSelection(.enabled).foregroundStyle(Color.ink)
            .padding(.horizontal, 16).padding(.vertical, 11)
            .background(Color.brand, in: .rect(cornerRadius: 18))
            .frame(maxWidth: .infinity, alignment: .trailing).padding(.leading, 48)
    }
}

struct AnswerCard: View {
    var entry: Entry
    @Environment(AppModel.self) private var app

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            AnswerText(text: entry.answer)
            Text(summary).font(.subheadline).foregroundStyle(Color.quiet)
            HStack(spacing: 4) {
                action("doc.on.doc", app.t("Copy", "Copiar")) { UIPasteboard.general.string = entry.answer }
                ShareLink(item: entry.answer) { icon("square.and.arrow.up") }.accessibilityLabel(app.t("Share", "Partilhar"))
                if app.pending == nil && app.canAnswer {
                    action("arrow.counterclockwise", app.t("Ask again", "Perguntar de novo")) {
                        app.newConversation()
                        app.send(entry.question)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var summary: String {
        if entry.cached { return app.t("From the cache, free", "Da cache, grátis") }
        let time = entry.seconds.formatted(.number.precision(.fractionLength(1)).locale(app.locale)) + " s"
        let cost = entry.cost.map { $0 == 0 ? app.t("free", "grátis") : app.money($0) }
        return [entry.provider.name, time, cost].compactMap(\.self).joined(separator: ", ")
    }

    private func action(_ name: String, _ label: String, run: @escaping () -> Void) -> some View {
        Button(action: run) { icon(name) }.accessibilityLabel(label)
    }

    private func icon(_ name: String) -> some View {
        Image(systemName: name).foregroundStyle(Color.quiet).frame(width: 44, height: 44).contentShape(.rect)
    }
}
