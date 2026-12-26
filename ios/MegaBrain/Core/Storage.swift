import Foundation
import Security

/// One question and its answer. The history, the cache and the savings all come from here.
struct Entry: Codable, Identifiable, Equatable, Sendable {
    var id = UUID()
    var conversation: UUID
    var date = Date()
    var question: String
    var answer: String
    var provider: Provider
    var model: String
    var tier: Tier
    var usage: Usage
    var cached = false
    var seconds: Double
    /// nil when the model's price is unknown.
    var cost: Double?
    /// The same answer on the comparison model.
    var baseline: Double?
    var key: String
    var reusable: Bool

    var saved: Double { max(0, (baseline ?? 0) - (cost ?? baseline ?? 0)) }
}

/// Encrypted by iOS while the device is locked, and left out of backups.
struct HistoryFile: Sendable {
    static let limit = 1000
    /// nil keeps everything in memory, for the example mode.
    var url: URL?

    static var standard: HistoryFile {
        HistoryFile(url: URL.applicationSupportDirectory.appending(path: "history.json"))
    }

    func load() -> [Entry] {
        guard let url, let data = try? Data(contentsOf: url) else { return [] }
        if let entries = try? JSONDecoder().decode([Entry].self, from: data) { return entries }
        // Never write over a file that could not be read.
        try? FileManager.default.moveItem(at: url, to: url.deletingPathExtension().appendingPathExtension("damaged-\(Int(Date().timeIntervalSince1970)).json"))
        return []
    }

    func save(_ entries: [Entry]) {
        guard var url, let data = try? JSONEncoder().encode(entries) else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic, .completeFileProtection])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
    }

    func delete() {
        guard let url else { return }
        let folder = url.deletingLastPathComponent()
        for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        where file.lastPathComponent.hasPrefix("history.") {
            try? FileManager.default.removeItem(at: file)
        }
    }
}

protocol KeyStoring: Sendable {
    func key(for provider: Provider) -> String?
    func set(_ key: String?, for provider: Provider)
}

/// Keys live only in this device's Keychain. They are never synced or restored to another device.
struct Keychain: KeyStoring {
    private func query(_ provider: Provider) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "dev.ividi.megabrain", kSecAttrAccount: provider.rawValue]
    }

    func key(for provider: Provider) -> String? {
        var query = query(provider)
        query[kSecReturnData] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    func set(_ key: String?, for provider: Provider) {
        SecItemDelete(query(provider) as CFDictionary)
        guard let key else { return }
        var query = query(provider)
        query[kSecValueData] = Data(key.utf8)
        query[kSecAttrAccessible] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(query as CFDictionary, nil)
    }
}
