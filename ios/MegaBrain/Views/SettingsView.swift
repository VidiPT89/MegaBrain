import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @State private var editing: Provider?
    @State private var confirming: Deletion?

    private enum Deletion: Identifiable { case history, everything; var id: Self { self } }

    var body: some View {
        @Bindable var app = app
        NavigationStack {
            VStack(spacing: 0) {
                ExampleBanner()
                Form {
                    Section {
                        LabeledContent("Apple Intelligence", value: deviceStatus)
                        ForEach(Provider.cloud) { provider in
                            Button { editing = provider } label: {
                                LabeledContent(provider.name) {
                                    Text(app.keys.contains(provider) ? app.t("Key added", "Chave adicionada") : provider.hasFreeTier ? app.t("Add, free plan", "Adicionar, plano grátis") : app.t("Add", "Adicionar"))
                                }
                            }
                            .foregroundStyle(Color.primary)
                            .accessibilityIdentifier("provider-\(provider.rawValue)")
                        }
                    } header: { Text(app.t("Who can answer", "Quem pode responder")) } footer: {
                        Text(app.t("Your keys stay in the Keychain of this device.", "As tuas chaves ficam no Porta-chaves deste aparelho."))
                    }
                    Section(app.t("Savings", "Poupança")) {
                        Picker(app.t("Compare with", "Comparar com"), selection: $app.baselineModel) {
                            ForEach(Prices.all.filter { $0.input >= 1 }) { Text($0.label).tag($0.id) }
                        }
                    }
                    Section(app.t("Appearance", "Aspeto")) {
                        Picker(app.t("Language", "Idioma"), selection: $app.language) {
                            Text("English").tag(Language.en)
                            Text("Português").tag(Language.pt)
                        }
                        Picker(app.t("Theme", "Tema"), selection: $app.appearance) {
                            Text(app.t("System", "Sistema")).tag(Appearance.system)
                            Text(app.t("Light", "Claro")).tag(Appearance.light)
                            Text(app.t("Dark", "Escuro")).tag(Appearance.dark)
                        }
                    }
                    Section(app.t("Your data", "Os teus dados")) {
                        Button(app.t("Delete history", "Apagar histórico"), role: .destructive) { confirming = .history }
                        Button(app.t("Delete everything", "Apagar tudo"), role: .destructive) { confirming = .everything }
                    }
                    Section {
                        if !app.isExample {
                            Button(app.t("See the app with example data", "Ver a app com dados de exemplo")) { app.startExample() }
                        }
                        Link(app.t("Privacy policy", "Política de privacidade"), destination: URL(string: "https://github.com/VidiPT89/MegaBrain/blob/main/ios/PRIVACY.md")!)
                        Link(app.t("Help", "Ajuda"), destination: URL(string: "https://github.com/VidiPT89/MegaBrain/issues")!)
                    } footer: {
                        Text("MegaBrain \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")\nDavid Arsénio Martins")
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .background(Color.page)
            .navigationTitle(app.t("Settings", "Definições"))
            .sheet(item: $editing) { KeySheet(provider: $0) }
            .alert(app.t("Delete for good?", "Apagar de vez?"), isPresented: .init(get: { confirming != nil }, set: { if !$0 { confirming = nil } }), presenting: confirming) { what in
                Button(app.t("Delete", "Apagar"), role: .destructive) { what == .history ? app.deleteHistory() : app.deleteEverything() }
                Button(app.t("Cancel", "Cancelar"), role: .cancel) {}
            } message: { what in
                Text(what == .history
                    ? app.t("Your questions, answers and savings are deleted from this device.", "As tuas perguntas, respostas e poupança são apagadas deste aparelho.")
                    : app.t("Your keys, history and settings are deleted from this device.", "As tuas chaves, histórico e definições são apagados deste aparelho."))
            }
        }
    }

    private var deviceStatus: String {
        switch app.deviceState {
        case .ready: app.t("Ready, free", "Pronto, grátis")
        case .off: app.t("Turned off", "Desligado")
        case .downloading: app.t("Downloading", "A descarregar")
        case .unsupported: app.t("Not on this device", "Não existe neste aparelho")
        }
    }
}

/// Adding a key is also where the person agrees to send questions to that company.
struct KeySheet: View {
    var provider: Provider
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var key = ""
    @State private var model = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField(app.keys.contains(provider) ? app.t("Paste a new key to replace it", "Cola uma chave nova para a trocar") : app.t("Paste your key", "Cola a tua chave"), text: $key)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityIdentifier("key")
                    if let page = provider.keyPage {
                        Link(provider.hasFreeTier ? app.t("Get a free key", "Obter uma chave grátis") : app.t("Get a key", "Obter uma chave"), destination: page)
                    }
                } footer: {
                    Text(app.t(
                        "When \(provider.name) answers, your question and the rest of that conversation go straight from this device to \(provider.name), a third-party AI service, under its own privacy policy. Remove the key to stop.",
                        "Quando a resposta vem de \(provider.name), a tua pergunta e o resto dessa conversa vão diretamente deste aparelho para \(provider.name), um serviço de IA de terceiros, segundo a política de privacidade dele. Para parares, remove a chave."))
                }
                Section {
                    Picker(app.t("Model", "Modelo"), selection: $model) {
                        ForEach(Prices.models(of: provider)) { Text($0.label).tag($0.id) }
                    }
                }
                Section {
                    Button(app.keys.contains(provider) && key.isEmpty ? app.t("Save", "Guardar") : app.t("Allow and save", "Autorizar e guardar")) {
                        if !key.isEmpty { app.setKey(key, for: provider) }
                        app.setModel(model, for: provider)
                        dismiss()
                    }
                    .fontWeight(.semibold)
                    .disabled(key.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !app.keys.contains(provider))
                    if app.keys.contains(provider) {
                        Button(app.t("Remove key", "Remover chave"), role: .destructive) {
                            app.setKey(nil, for: provider)
                            dismiss()
                        }
                    }
                }
            }
            .navigationTitle(provider.name).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(app.t("Cancel", "Cancelar")) { dismiss() } } }
        }
        .onAppear { model = app.model(for: provider) }
    }
}
