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
- [ ] 12. **Honest wording:** "Safe to spend today" becomes "Estimated daily budget"; the month-end forecast sits behind a tap.
- [ ] 13. **A shorter Plan tab:** keep the cards that ask for a decision, drop the rest.
- [ ] 14. **One way to create a budget** instead of the wizard, new-budget sheet, templates and budgets list overlapping.
- [ ] 15. **Charts read aloud:** each month's spent and plan for VoiceOver.

## Under the hood
- [ ] 16. **Split `budgetModel.ts`** (about 1,900 lines) into smaller modules, with no change in behaviour.
