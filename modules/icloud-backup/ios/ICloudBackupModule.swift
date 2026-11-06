import ExpoModulesCore
import Foundation

/// Stores small text files in the app's iCloud Drive container (iCloud Drive › Budget Buddy).
/// Every function runs off the main thread, as the ubiquity APIs require.
public class ICloudBackupModule: Module {
  private let containerId = "iCloud.com.rahulkumar.budgetbuddy"

  public func definition() -> ModuleDefinition {
    Name("ICloudBackup")

    AsyncFunction("isAvailable") { () -> Bool in
      return FileManager.default.ubiquityIdentityToken != nil && self.documentsURL() != nil
    }

    AsyncFunction("writeFile") { (name: String, contents: String) in
      guard let dir = self.documentsURL() else { throw ICloudUnavailableException() }
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let url = dir.appendingPathComponent(name)
      var coordinatorError: NSError?
      var writeError: Error?
      NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: .forReplacing, error: &coordinatorError) { target in
        do {
          try contents.write(to: target, atomically: true, encoding: .utf8)
        } catch {
          writeError = error
        }
      }
      if let error = coordinatorError { throw error }
      if let error = writeError { throw error }
    }

    /// Returns the file's text, or nil if it doesn't exist in iCloud. Waits up to `waitSeconds`
    /// for iCloud to download a newer copy from another device.
    AsyncFunction("readFile") { (name: String, waitSeconds: Double) -> String? in
      guard let dir = self.documentsURL() else { throw ICloudUnavailableException() }
      let url = dir.appendingPathComponent(name)
      let fileManager = FileManager.default
      let deadline = Date().addingTimeInterval(waitSeconds)
      var requested = false

      while true {
        if fileManager.fileExists(atPath: url.path) {
          let status = (try? url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey]))?.ubiquitousItemDownloadingStatus
          if status == nil || status == .current { break }
        }
        if !requested {
          // Fails harmlessly when the file doesn't exist (yet).
          try? fileManager.startDownloadingUbiquitousItem(at: url)
          requested = true
        }
        if Date() >= deadline { break }
        Thread.sleep(forTimeInterval: 0.25)
      }

      guard fileManager.fileExists(atPath: url.path) else { return nil }
      var coordinatorError: NSError?
      var readError: Error?
      var text: String?
      NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordinatorError) { target in
        do {
          text = try String(contentsOf: target, encoding: .utf8)
        } catch {
          readError = error
        }
      }
      if let error = coordinatorError { throw error }
      if let error = readError { throw error }
      return text
    }
  }

  private func documentsURL() -> URL? {
    return FileManager.default
      .url(forUbiquityContainerIdentifier: containerId)?
      .appendingPathComponent("Documents", isDirectory: true)
  }
}

internal final class ICloudUnavailableException: Exception {
  override var reason: String {
    "iCloud Drive isn't available. Sign in to iCloud and turn on iCloud Drive in Settings."
  }
}
