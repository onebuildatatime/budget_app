# Adds the Home Screen widget (ios/BudgetBuddyWidget) to the Xcode project. Run once from ios/, after signing in
# to Xcode (Settings › Accounts) so the widget's ID and the App Group can be registered:
#   cd ios && ruby ../scripts/add-widget-target.rb
# then add the App Group to the app (see ios/BudgetBuddyWidget/README.md) and build.
require 'xcodeproj'
project = Xcodeproj::Project.open('BudgetBuddy.xcodeproj')
app = project.targets.find { |t| t.name == 'BudgetBuddy' }
abort 'already there' if project.targets.any? { |t| t.name == 'BudgetBuddyWidget' }
widget = project.new_target(:app_extension, 'BudgetBuddyWidget', :ios, '16.4', nil, :swift)
group = project.main_group.new_group('BudgetBuddyWidget', 'BudgetBuddyWidget')
src = group.new_reference('BudgetBuddyWidget.swift')
group.new_reference('Info.plist')
group.new_reference('BudgetBuddyWidget.entitlements')
widget.add_file_references([src])
%w[WidgetKit SwiftUI].each do |fw|
  ref = project.frameworks_group.new_reference("System/Library/Frameworks/#{fw}.framework", :sdk_root)
  widget.frameworks_build_phase.add_file_reference(ref)
end
app_release = app.build_configurations.find { |c| c.name == 'Release' }.build_settings
widget.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.rahulkumar.budgetbuddy.widget'
  s['INFOPLIST_FILE'] = 'BudgetBuddyWidget/Info.plist'
  s['CODE_SIGN_ENTITLEMENTS'] = 'BudgetBuddyWidget/BudgetBuddyWidget.entitlements'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = app_release['TARGETED_DEVICE_FAMILY'] || '1,2'
  s['MARKETING_VERSION'] = app_release['MARKETING_VERSION']
  s['CURRENT_PROJECT_VERSION'] = app_release['CURRENT_PROJECT_VERSION']
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.4'
  s['SKIP_INSTALL'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['DEVELOPMENT_TEAM'] = app_release['DEVELOPMENT_TEAM'] if app_release['DEVELOPMENT_TEAM']
end
app.add_dependency(widget)
embed = app.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
bf = embed.add_file_reference(widget.product_reference)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
project.save
puts 'added'
