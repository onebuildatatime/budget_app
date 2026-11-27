import AppIntents
import UIKit

/// "Add an expense in Budget Buddy" for Siri, Shortcuts and Spotlight. Opens the app's add sheet with the
/// amount (and note) filled in, so the user still picks the category and confirms.
struct AddExpenseIntent: AppIntent {
  static var title: LocalizedStringResource = "Add expense"
  static var description = IntentDescription("Opens Budget Buddy with a new expense filled in.")
  static var openAppWhenRun = true

  @Parameter(title: "Amount", requestValueDialog: "How much did you spend?")
  var amount: Double

  @Parameter(title: "Note")
  var note: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Add \(\.$amount) expense") { \.$note }
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    var link = URLComponents()
    link.scheme = "budgetbuddy"
    link.host = "add"
    link.queryItems = [URLQueryItem(name: "amount", value: String(amount))]
    if let note, !note.isEmpty { link.queryItems?.append(URLQueryItem(name: "note", value: note)) }
    if let url = link.url { await UIApplication.shared.open(url) }
    return .result()
  }
}

struct BudgetBuddyShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: AddExpenseIntent(),
      phrases: ["Add an expense in \(.applicationName)", "Log spending in \(.applicationName)", "\(.applicationName) add expense"],
      shortTitle: "Add expense",
      systemImageName: "plus.circle"
    )
  }
}
