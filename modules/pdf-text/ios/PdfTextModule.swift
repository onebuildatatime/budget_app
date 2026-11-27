import ExpoModulesCore
import Foundation
import PDFKit

/// Extracts the words of a PDF with their positions, so tables can be rebuilt in JS.
/// PDF text order often doesn't follow the table's rows, but word positions do.
public class PdfTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PdfText")

    /// Returns [page, x, y, maxX, text] per word, with y measured from the top of the page.
    AsyncFunction("words") { (uri: String) -> [[Any]] in
      let url = URL(string: uri).flatMap { $0.isFileURL ? $0 : nil } ?? URL(fileURLWithPath: uri)
      guard let document = PDFDocument(url: url) else { throw PdfUnreadableException() }
      let wordPattern = try NSRegularExpression(pattern: "\\S+")
      var words: [[Any]] = []
      for index in 0..<document.pageCount {
        guard let page = document.page(at: index), let text = page.string else { continue }
        let height = page.bounds(for: .mediaBox).height
        let ns = text as NSString
        for match in wordPattern.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
          guard let selection = page.selection(for: match.range) else { continue }
          let bounds = selection.bounds(for: page)
          if bounds.isEmpty { continue }
          words.append([index, Double(bounds.minX), Double(height - bounds.midY), Double(bounds.maxX), ns.substring(with: match.range)])
        }
      }
      return words
    }
  }
}

internal final class PdfUnreadableException: Exception {
  override var reason: String { "The PDF could not be opened." }
}
