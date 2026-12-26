import SwiftUI

struct HistoryView: View {
    var openAsk: () -> Void
    @Environment(AppModel.self) private var app
    @State private var search = ""

    private var results: [Entry] {
        let all = app.entries.reversed()
        return search.isEmpty ? Array(all) : all.filter { $0.question.localizedStandardContains(search) || $0.answer.localizedStandardContains(search) }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ExampleBanner()
                List {
                    ForEach(results) { entry in
                        NavigationLink(value: entry.id) { row(entry) }
                            .listRowBackground(Color.page)
                            .swipeActions { Button(app.t("Delete", "Apagar"), role: .destructive) { app.delete(entry) } }
                    }
                }
                .listStyle(.plain).scrollContentBackground(.hidden)
                .overlay {
                    if app.entries.isEmpty {
                        ContentUnavailableView(app.t("No questions yet", "Ainda sem perguntas"), systemImage: "clock",
                                               description: Text(app.t("Your questions stay on this device.", "As tuas perguntas ficam neste aparelho.")))
                    } else if results.isEmpty {
                        ContentUnavailableView(app.t("Nothing found", "Nada encontrado"), systemImage: "magnifyingglass")
                    }
                }
            }
            .background(Color.page)
            .searchable(text: $search, prompt: app.t("Search", "Pesquisar"))
            .navigationTitle(app.t("History", "Histórico"))
            .navigationDestination(for: UUID.self) { id in
                if let entry = app.entries.first(where: { $0.id == id }) { detail(entry) }
            }
        }
    }

    private func row(_ entry: Entry) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(entry.question).lineLimit(2)
            Text("\(entry.cached ? app.t("Cache", "Cache") : entry.provider.name), \(entry.date.formatted(.dateTime.day().month().hour().minute().locale(app.locale)))")
                .font(.subheadline).foregroundStyle(Color.quiet)
        }
        .padding(.vertical, 4)
    }

    private func detail(_ entry: Entry) -> some View {
        Page {
            Question(text: entry.question)
            AnswerCard(entry: entry)
            Button(app.t("Continue this conversation", "Continuar esta conversa")) {
                app.open(entry)
                openAsk()
            }
            .buttonStyle(FilledButton())
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
