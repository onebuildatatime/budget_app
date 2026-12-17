# Improvement plan

From the December 2026 review. One item at a time: each is built, tested, installed on the phone and ticked here.

## Safety first
- [x] 1. **Backups you can trust.** Each backup gets its own name (to the second, never overwriting another), a failed backup says so, and a backup is saved before an iCloud copy replaces this phone's data.
- [x] 2. **Remove the unused server code.** `functions/` (a Gemini backend the app never calls), `firebase.json` and `firestore.rules`: the app promises no servers.
- [x] 3. **No silent clean-up.** The background tidy keeps only exact, sure fixes (the same imported row twice). Merging alike categories and removing likely duplicates become a "Review clean-up" list you approve.

## Importing a month (the main way in)
- [x] 4. **Every picked file is imported**, not only the yearly one when several are chosen.
- [x] 5. **Import review.** Before anything is written: the payments that are new, the ones that change, and the ones that look like duplicates, by name and amount.
- [x] 6. **Refunds reduce their category** instead of counting as income.
- [x] 7. **Line budgets carried over, with your OK.** When a sheet doesn't split a category into lines and last month's lines had budgets for the same total, offer them.
- [x] 8. **"Import next month"** on Home near the month's end.

## Adding payments
- [x] 9. **Undo after saving a payment**, including what it added to a goal.
- [x] 10. **Repeat a recent payment** (same category, line and amount) in one tap.
- [x] 11. **Search all payments**, across months: the month's search also lists matches from every other month.

## Simpler and clearer
The app should answer three questions without effort: *how much is left this month*, *where did it go*, and *what do I need to decide*. Everything else is optional, a tap away.

- [x] 12. **One answer on Home:** "left this month" is the headline, in every look. "Safe to spend today" becomes "Estimated daily budget"; the month-end forecast sits behind a tap.
- [x] 13. **A shorter Plan tab:** only cards that ask for a decision (clean-up, line budgets, rebalance, fewer categories, income check, bills that changed price, goals). Where you spend most, expensive months, trips, goals what-if and this year vs last year go (the Year view already tells the year).
- [x] 14. **One way to create a budget:** "New month" offers import a sheet (the main way), copy last month, or start empty. The wizard, the new-budget sheet and templates become that one sheet.
- [x] 15. **Words before charts:** each chart gets one plain sentence above it ("You spent €1,240 of €1,500; most on Household"), which VoiceOver also reads. The charts stay for those who like them.
- [x] 16. **A tidier Menu:** Budget (with its currency and accounts) · Data (Import a sheet first, then Backups, Export, iCloud) · Preferences · Appearance. Export and Backups were already one sheet each.
- [x] 17. **Needs / Wants / Savings only if you want them:** off by default (Menu › Preferences). Off, the editor lists each month's categories in their own order, the category sheet has no type picker, and the year split and money-flow chart skip the grouping.

## Under the hood
- [x] 18. **Split `budgetModel.ts`** into `src/model/` (types, constants, themes, core helpers, normalize, months, totals). `budgetModel.ts` re-exports the same 74 names, so nothing else changed.

## The monthly budget, next (December 2026, after starting from December only)
- [x] 19. **Bill budgets remembered:** when a sheet leaves money on a bills category and last month's budget for one bill fills exactly that gap (Transport €59.50 − €56 paid = €3.50), that bill gets last month's budget.
- [x] 20. **Saving more isn't overspending:** a savings category above its plan shows "extra saved" in green, never "over" in red.
- [x] 21. **Bills still to come:** last month's bills not yet paid this month, listed in the bills category ("Engie electricity €39, not paid yet"), with the total still due on Home.
- [x] 22. **Clone a month:** "Copy December into January" in one tap from Home near the month's end and from the months list: same categories, lines and budgets, ready to adjust.
- [x] 23. **Simpler adding and editing:** change a category's or a line's budget where you see it (tap the amount), add a line with its budget in one step, and fewer screens between you and a number.
- [x] 24. **"Update December":** importing a sheet for a month already here updates that month by default and reviews only what changed.
- [x] 25. **Month-end wrap-up:** on a new month's first day, one plain screen: spent against plan, what went over or under, what was saved, and import or copy the new month.

## Trips and goals
- [x] 26. **A trip paid from a goal:** pick a goal for a trip (when creating or editing it); the goal's money left can become the trip's budget, and every trip payment comes out of the goal. Goals show the trip's spending and what's left.
- [x] 27. **The goal on the trip's Home:** saved, spent on this trip, left in the goal; a warning when the trip spends more than the goal holds.
- [x] 28. **Saving up for a trip:** before the trip starts, its Home shows the goal's progress and what to put aside each month to get there.
- [x] 29. **Trip wrap-up:** when the trip ends, one screen: spent against the budget, by category, and what's left stays in the goal (or what came from elsewhere).
- [x] 30. **Trip insights:** in Insights › Month for a trip: what was paid before you left, during and after; the cost of a day there against the budget's; the biggest day and payment; where the money went; the total in your own currency for trips abroad.
- [x] 31. **Trip sheets import as trips:** a sheet titled as a trip, or covering three weeks or less, becomes a trip budget with its dates, paid from a goal if you pick one.
- [x] 32. **What a trip took beyond its goal:** the trip wrap-up offers "Add €312.67 to May": the overspend goes into that month's travel category (or a new "Trips" one), so the month shows what the trip really cost it.
- [x] 33. **Paying back:** for "Spent by others – to repay", a card lists what others paid for you; tick each off when it's paid back.
- [x] 34. **Your trips side by side:** in a trip's Insights, every trip with its cost and its cost a day ("Côte d'Ivoire cost the most a day: €201").
- [x] 35. **Plan a trip from past ones:** a new trip suggests a budget from what your past trips cost a day, for its number of days.
- [x] 36. **Trips in the Year view:** the year's trips with their total, on top of the monthly spending.
- [x] 37. **Importing a trip again updates it:** a trip sheet whose name or dates match a trip you have replaces that trip's categories and payments instead of adding a second one.
- [x] 38. **Trip PDFs keep whole names:** a wide gap in a category's name ("Spent by others - to repay") is no longer taken for the detail column, which had split names like "Decathlon Slippers" into a made-up line.
- [x] 39. **Trips kept in a month:** lines of a monthly budget named like a trip ("SPA Getaway", "Autumn Escape") show in Trips (a trip's Insights, the Year view, the new-trip suggestion) with their days, cost and cost a day, without moving any payment. Trip funds and money put aside aren't trips; each line has a "Show in Trips" switch.

## The year, goals and trips
- [x] 40. **Your year in review:** at the top of the Year view, the year in plain facts: spent against plan, saved, the best and hardest month, where most of it went, what went over most often, trips (put aside against spent) and goals. From mid-December to mid-January, Home offers it.
- [x] 41. **Lines linked to their goals:** lines named like a goal ("India trip fund") and not linked are offered on Goals; one tap links them from this month on, so each month's saving reaches its goal. Money already in the goals stays as it is.
- [x] 42. **Clearer trips:** the year's trips as twelve months with a dot where each trip happened (bigger for dearer ones); each trip's bar shows what it cost, with a suitcase for trip budgets and a pin for trips kept in a month.
- [x] 43. **Get a month ready:** before a month starts (on Home in the last days of the one before, or in its own first week), what recent months say should change in its plan: a trip line copied from last month ("SPA Getaway was a November trip"), a budget that went over in most of the last six months (set it to what it usually takes), money still put aside for a reached goal, and a goal with a date that needs more each month. Each with Change (and Undo) or Keep.
- [x] 44. **One card at a time on Home:** the first card with something to say (month wrap-up, set up next month, get it ready, bills to come, the year in review), then "2 more to see", so what's left this month stays on top.
- [x] 45. **A category's history through renames:** "Get ready" follows a category back month by month by its key or a clearly alike name ("Lifestyle and Flex" → "Lifestyle" → "Lifestyle & Personal"), and only suggests a new budget when one of the last two months went over.
- [x] 46. **Money put aside and to pay back, your choice:** two ticks in the category sheet override what its name suggests ("MeDirect" is savings), in every month it's in.
- [x] 47. **Dismissed stays dismissed:** "Not now" and "Keep" are no longer dropped once 500 have built up; only choices about months over a year old are let go.
- [x] 48. **Dates for goals:** a goal without a date offers three (in 6, 12 and 24 months), each with what it needs a month; one with a date says what this month's plan puts into it, and how much short.
- [x] 49. **Closing the year:** in January, Home's year card says the year is done, with its totals, and "Keep a copy" saves the whole budget on the phone for good and shares the year's file to keep elsewhere.
- [x] 50. **What's saved follows your choice:** the year's "saved" counts categories you marked as money put aside, not only the Savings type.
- [ ] 51. **Home Screen widget, "Left this month":** the app writes the numbers, the widget is written (ios/BudgetBuddyWidget). To switch on once Xcode has an Apple account signed in: see its README.
- [x] 52. **Days out found by themselves:** a line with several payments in a day or two, one of them for getting there or a souvenir ("Monschau Christmas Market": train tickets, lunch, socks), shows in Trips like one named as a trip. Its "Show in Trips" switch shows it as on.
- [x] 53. **Where a trip's money went:** tap a trip in Trips to see it in plain groups (food and drink, getting there, places to stay, things to do, things bought, visas and insurance), each with what it was for, and its biggest payment.
- [x] 54. **A month's trips in its Insights:** a monthly budget's month shows the trips it had, each opening the same way.
- [x] 55. **Home's cards were all hidden:** the one-at-a-time wrapper measured cards inside a zero-height box, which reports no height; they're now measured out of sight at full size. Found by looking at the screens in the simulator.
- [x] 56. **Saving more is never "over" in Insights:** the month's story line and the rings now say "extra saved" for savings, as Home does.
- [x] 57. **Day trips read as day trips:** one date and "Day trip" instead of "Dec 12 – Dec 12", no cost per day, long names on two lines; category names wrap on Home instead of being cut off.
- [x] 58. **A trip against what you put aside for it:** a day trip is set against its month's day-trip line ("Montly Day trips had €120 for it: it cost €12.88 more"), a longer one against its getaways line.
- [x] 59. **The year follows renamed categories:** "Recurring" → "Recurring-BeoBank" → "Fixed and Recurring" is one category in the year review and in what went over most often.
- [x] 60. **Asked, not guessed, what was saving:** the year review lists categories that look like transfers (MeDirect: one round amount a month, no lines) and asks which went to savings, so "Saved" counts them.
