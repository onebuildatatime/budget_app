# Home Screen widget: "Left this month"

The app writes `widget.json` (src/ui/widgetSync.ts) into the App Group `group.com.rahulkumar.budgetbuddy`; the
widget shows it. Not in the build yet: registering the widget's ID and the App Group needs an Apple account in
Xcode (Settings › Accounts). Then:

1. `cd ios && ruby ../scripts/add-widget-target.rb`
2. Add to `ios/BudgetBuddy/BudgetBuddy.entitlements` and to `app.json` › `ios.entitlements`:
   `com.apple.security.application-groups` = `["group.com.rahulkumar.budgetbuddy"]`
3. Build with `-allowProvisioningUpdates`.
