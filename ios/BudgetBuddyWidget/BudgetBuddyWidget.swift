import SwiftUI
import WidgetKit

/// What the app wrote for the widget (src/logic/widgetData.ts): ready to show, already in the app's language.
struct Snapshot: Codable {
  let title: String
  let left: String
  let detail: String
  let caption: String
  let ratio: Double
  let over: Bool
  let updatedAt: String
}

private let group = "group.com.rahulkumar.budgetbuddy"

private func readSnapshot() -> Snapshot? {
  guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
        let data = try? Data(contentsOf: dir.appendingPathComponent("widget.json")) else { return nil }
  return try? JSONDecoder().decode(Snapshot.self, from: data)
}

struct Entry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: Date(), snapshot: Snapshot(title: "December", left: "€1,240 left", detail: "of €3,300", caption: "14 days left", ratio: 0.62, over: false, updatedAt: ""))
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(context.isPreview ? placeholder(in: context) : Entry(date: Date(), snapshot: readSnapshot()))
  }

  // The app asks for a new timeline when it goes to the background; otherwise every half hour.
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let entry = Entry(date: Date(), snapshot: readSnapshot())
    completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60))))
  }
}

struct LeftView: View {
  let entry: Entry
  @Environment(\.widgetFamily) private var family

  var body: some View {
    if let s = entry.snapshot {
      VStack(alignment: .leading, spacing: 4) {
        Text(s.title.uppercased())
          .font(.caption2.weight(.semibold))
          .foregroundStyle(.secondary)
        Spacer(minLength: 0)
        Text(s.left)
          .font(family == .systemSmall ? .title3.weight(.bold) : .title.weight(.bold))
          .foregroundStyle(s.over ? Color.red : Color.primary)
          .minimumScaleFactor(0.6)
          .lineLimit(1)
        Text(s.detail)
          .font(.caption)
          .foregroundStyle(.secondary)
        ProgressView(value: s.ratio)
          .tint(s.over ? .red : .accentColor)
        Text(s.caption)
          .font(.caption2)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    } else {
      VStack(alignment: .leading, spacing: 4) {
        Text("Budget Buddy").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
        Spacer(minLength: 0)
        Text("Open the app to set up this month.").font(.footnote)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
  }
}

struct BudgetBuddyWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "LeftThisMonth", provider: Provider()) { entry in
      if #available(iOS 17.0, *) {
        LeftView(entry: entry).containerBackground(.fill.tertiary, for: .widget)
      } else {
        LeftView(entry: entry).padding()
      }
    }
    .configurationDisplayName("Left this month")
    .description("What's left of this month's budget.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct BudgetBuddyWidgets: WidgetBundle {
  var body: some Widget {
    BudgetBuddyWidget()
  }
}
