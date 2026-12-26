import Charts
import SwiftUI

struct SavingsView: View {
    @Environment(AppModel.self) private var app

    private struct Day: Identifiable { let date: Date, cached: Bool, count: Int; var id: String { "\(date)\(cached)" } }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ExampleBanner()
                if app.entries.isEmpty {
                    ContentUnavailableView(app.t("Nothing saved yet", "Ainda sem poupança"), systemImage: "chart.bar",
                                           description: Text(app.t("Ask something and see here what it cost and what you saved.", "Faz uma pergunta e vê aqui quanto custou e quanto poupaste.")))
                        .background(Color.page)
                } else {
                    Page {
                        panel
                        figures
                        chart
                        providers
                    }
                }
            }
            .background(Color.page)
            .navigationTitle(app.t("Savings", "Poupança"))
        }
    }

    private var spent: Double { app.entries.reduce(0) { $0 + ($1.cost ?? 0) } }
    private var saved: Double { app.entries.reduce(0) { $0 + $1.saved } }

    private var panel: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(app.t("You saved", "Poupaste")).font(.body.weight(.semibold))
            Text(app.money(saved)).font(.system(size: 68, weight: .black).width(.condensed)).minimumScaleFactor(0.5).lineLimit(1)
            Text(app.t("compared with sending everything to \(Prices.label(for: app.baselineModel))", "em comparação com enviar tudo para \(Prices.label(for: app.baselineModel))"))
        }
        .foregroundStyle(Color.ink)
        .frame(maxWidth: .infinity, alignment: .leading).padding(22)
        .background(Color.brand, in: .rect(cornerRadius: 22))
        .accessibilityElement(children: .combine)
    }

    private var figures: some View {
        let cached = app.entries.count(where: \.cached)
        return HStack(alignment: .top, spacing: 16) {
            figure(app.money(spent), app.t("Spent", "Gasto"))
            figure(app.entries.count.formatted(), app.t("Questions", "Perguntas"))
            figure("\(cached * 100 / max(1, app.entries.count))%", app.t("From the cache", "Da cache"))
        }
    }

    private func figure(_ value: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.headline(.title)).lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.subheadline).foregroundStyle(Color.quiet)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var days: [Day] {
        let calendar = Calendar.current
        let first = calendar.date(byAdding: .day, value: -13, to: calendar.startOfDay(for: .now))!
        let groups = Dictionary(grouping: app.entries.filter { $0.date >= first }) { calendar.startOfDay(for: $0.date) }
        return (0..<14).flatMap { offset -> [Day] in
            let date = calendar.date(byAdding: .day, value: offset, to: first)!
            let entries = groups[date] ?? []
            let cached = entries.count(where: \.cached)
            return [Day(date: date, cached: false, count: entries.count - cached), Day(date: date, cached: true, count: cached)]
        }
    }

    private var chart: some View {
        let new = app.t("New answers", "Respostas novas"), repeated = app.t("From the cache", "Da cache")
        return VStack(alignment: .leading, spacing: 12) {
            Text(app.t("Last 14 days", "Últimos 14 dias")).font(.headline(.title2)).accessibilityAddTraits(.isHeader)
            Chart(days) { day in
                BarMark(x: .value(app.t("Day", "Dia"), day.date, unit: .day), y: .value(app.t("Questions", "Perguntas"), day.count))
                    .foregroundStyle(by: .value(app.t("Kind", "Tipo"), day.cached ? repeated : new))
            }
            .chartForegroundStyleScale([new: Color.brand, repeated: Color.amber])
            .chartXAxis { AxisMarks(values: .stride(by: .day, count: 4)) { AxisValueLabel(format: .dateTime.day().month(.abbreviated).locale(app.locale)) } }
            .frame(height: 200)
        }
    }

    private var providers: some View {
        let rows = Dictionary(grouping: app.entries.filter { !$0.cached }, by: \.provider)
            .map { (provider: $0.key, count: $0.value.count, cost: $0.value.reduce(0) { $0 + ($1.cost ?? 0) }) }
            .sorted { $0.count > $1.count }
        return VStack(alignment: .leading, spacing: 12) {
            Text(app.t("Who answered", "Quem respondeu")).font(.headline(.title2)).accessibilityAddTraits(.isHeader)
            ForEach(rows, id: \.provider) { row in
                HStack {
                    Text(row.provider.name)
                    Spacer()
                    Text(row.count.formatted()).foregroundStyle(Color.quiet)
                    Text(row.cost == 0 ? app.t("free", "grátis") : app.money(row.cost)).fontWeight(.semibold).frame(minWidth: 84, alignment: .trailing)
                }
                .accessibilityElement(children: .combine)
            }
            Text(app.t("Costs are estimates from list prices. Free plans may cost you nothing.", "Os custos são estimativas pelos preços de tabela. Num plano grátis podes não pagar nada."))
                .font(.footnote).foregroundStyle(Color.quiet)
        }
    }
}
