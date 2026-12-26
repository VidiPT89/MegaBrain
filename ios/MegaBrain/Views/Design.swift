import SwiftUI

extension Color {
    static let brand = Color(red: 1, green: 0.416, blue: 0.149)
    static let amber = Color(red: 1, green: 0.71, blue: 0.18)
    static let ink = Color(red: 0.078, green: 0.051, blue: 0.031)
    static let surface = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.11, green: 0.098, blue: 0.09, alpha: 1) : UIColor(red: 0.957, green: 0.937, blue: 0.914, alpha: 1) })
    static let page = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.051, green: 0.047, blue: 0.043, alpha: 1) : .white })
    /// Links and selected items: the brand orange, darker on white so it can be read.
    static let action = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 1, green: 0.416, blue: 0.149, alpha: 1) : UIColor(red: 0.722, green: 0.227, blue: 0.031, alpha: 1) })
    static let quiet = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.72, green: 0.68, blue: 0.64, alpha: 1) : UIColor(red: 0.38, green: 0.34, blue: 0.31, alpha: 1) })
}

extension Font {
    /// The heavy, narrow titles of the brand.
    static func headline(_ style: TextStyle) -> Font { .system(style, weight: .heavy).width(.condensed) }
}

struct Logo: View {
    var size: CGFloat
    var body: some View {
        Image("Logo").resizable().frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.224, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct FilledButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold)).foregroundStyle(Color.ink)
            .padding(.horizontal, 20).frame(minHeight: 48)
            .background(Color.brand.opacity(configuration.isPressed ? 0.8 : 1), in: .rect(cornerRadius: 14))
    }
}

struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium)).foregroundStyle(Color.primary)
            .padding(.horizontal, 16).padding(.vertical, 12).frame(minHeight: 48)
            .background(Color.surface.opacity(configuration.isPressed ? 0.6 : 1), in: .rect(cornerRadius: 14))
    }
}

/// Keeps lines readable on iPad.
struct Page<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) { content }
                .padding(20).frame(maxWidth: 760).frame(maxWidth: .infinity)
        }
        .background(Color.page)
        .scrollDismissesKeyboard(.interactively)
    }
}

/// Shown on every screen while the example is on.
struct ExampleBanner: View {
    @Environment(AppModel.self) private var app
    var body: some View {
        if app.isExample {
            HStack {
                Text(app.t("Example data. Nothing is sent.", "Dados de exemplo. Nada é enviado."))
                    .font(.subheadline)
                Spacer(minLength: 12)
                Button { app.endExample() } label: {
                    Text(app.t("Leave", "Sair")).font(.subheadline.weight(.bold)).underline()
                        .frame(minWidth: 44, minHeight: 44).contentShape(.rect)
                }
                    .accessibilityIdentifier("leave-example")
            }
            .foregroundStyle(Color.ink)
            .padding(.leading, 16).padding(.trailing, 8)
            .background(Color.amber, in: .rect(cornerRadius: 14))
            .padding(.horizontal, 20).padding(.vertical, 6)
            .frame(maxWidth: 760)
        }
    }
}

/// Answers use simple Markdown: styles in the text, and blocks of code.
struct AnswerText: View {
    var text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(text.components(separatedBy: "```").enumerated()), id: \.offset) { i, part in
                if i.isMultiple(of: 2) {
                    let clean = part.trimmingCharacters(in: .newlines)
                    if !clean.isEmpty { Text(styled(clean)).fixedSize(horizontal: false, vertical: true) }
                } else {
                    let code = part.contains("\n") ? String(part.drop { $0 != "\n" }.dropFirst()) : part
                    ScrollView(.horizontal) {
                        Text(code.trimmingCharacters(in: .newlines)).font(.callout.monospaced()).padding(12)
                    }
                    .background(Color.page, in: .rect(cornerRadius: 10))
                }
            }
        }
        .textSelection(.enabled)
    }

    private func styled(_ text: String) -> AttributedString {
        (try? AttributedString(markdown: text, options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace))) ?? AttributedString(text)
    }
}

extension AppModel {
    func money(_ value: Double) -> String {
        let digits = value == 0 || value >= 1 ? 2 : value >= 0.01 ? 3 : 5
        return value.formatted(.currency(code: "USD").presentation(.narrow).precision(.fractionLength(digits)).locale(locale))
    }

    var locale: Locale { Locale(identifier: language == .pt ? "pt_PT" : "en_US") }

    func message(for error: AskError) -> String {
        switch error {
        case .noProvider: t("No model can answer yet. Turn on Apple Intelligence or add a key in Settings.", "Ainda nenhum modelo pode responder. Liga o Apple Intelligence ou adiciona uma chave nas Definições.")
        case .http(let provider, 401), .http(let provider, 403): t("\(provider.name) rejected your key. Check it in Settings.", "\(provider.name) recusou a tua chave. Confirma-a nas Definições.")
        case .http(let provider, 429): t("You reached the limit of your \(provider.name) plan. Wait a moment and try again.", "Atingiste o limite do teu plano em \(provider.name). Espera um pouco e tenta de novo.")
        case .http(let provider, 404): t("\(provider.name) does not know this model. Choose another in Settings.", "\(provider.name) não conhece este modelo. Escolhe outro nas Definições.")
        case .http(let provider, let status): t("\(provider.name) could not answer (error \(status)). Try again shortly.", "\(provider.name) não conseguiu responder (erro \(status)). Tenta de novo daqui a pouco.")
        case .unreachable(let provider): t("Could not reach \(provider.name). Check your connection.", "Não foi possível contactar \(provider.name). Confirma a ligação à internet.")
        case .device: t("The model on this device could not answer this question. Try other words, or add a key in Settings.", "O modelo deste aparelho não conseguiu responder a esta pergunta. Tenta com outras palavras ou adiciona uma chave nas Definições.")
        case .empty(let provider): t("\(provider.name) sent an empty answer. Try again.", "\(provider.name) enviou uma resposta vazia. Tenta de novo.")
        }
    }
}
