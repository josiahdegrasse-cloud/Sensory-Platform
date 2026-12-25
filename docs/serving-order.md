# Serving order and panelist setup

## Prepare a tasting

1. In Studies, use the imported survey setup or select **Create a tasting set** for two or more draft single-sample surveys in the same project. Verify the exact declarations for each food. Use a shared declaration only when it applies to every included sample. A single survey has no order to balance.
2. Choose the eligible panelists. Williams Latin square is the default for a new set and for draft triangle tests. Fixed order and independent randomization are also available. The triangle design rotates three codes. It does not change which of the two formulations is duplicated.
3. Review the assigned rows and the counts per position and ordered pair. Download the preparation CSV after finalizing the roster. Treat it as a private lab document. Import sample codes as text to preserve leading zeros.
4. Launch after checking the names and codes on the physical labels. Do not close one survey in a set before participants finish the set. Missing assignments or unavailable samples block the set in the participant interface. Manage eligibility across the entire set.
5. Returning panelists sign in. New panelists follow the email invitation or select **enter your box code**. Company workspace requests go to administrator review. Panelists must finish profile setup, consent and eligibility checks before tasting.

The inbox, questionnaire and response exports use the same serving codes. The stored presentation order records what the app instructed the panelist to taste. It cannot verify physical consumption. A second submission is a new run. The order guard operates in the web interface. Database assignment and eligibility rules still control access.

## Design and limits

The [StatPages Williams tables](https://statpages.info/latinsq.html) give the reference orientation. For n distinct treatments, a block contains n rows when n is even and 2n when odd. In a complete block each treatment occurs equally often in each position and each distinct ordered pair occurs equally often in adjacent positions. Partial blocks and withdrawals can change both counts.

The first serving descriptor in the existing products.samples JSON array stores the version, group, size, treatment index, method and frozen seat keys. An individual survey in a set has a single serving descriptor. Keys are deterministic lookups, not secrets. Eligibility is checked independently. A late box claim receives a stable row derived from its account and set, so existing labels remain usable. Check measured counts after any change to the panel. Completed-set statistics use the assigned rows for current members with responses for every study in the set.

Older active studies without design metadata retain their previous order. The supervised screening protocol reads its own workbook sequences and never uses this scheduler.

## Regression checks

Run `pnpm test` for all reference sizes 2–26, carryover counts, incomplete sets, withdrawals and legacy orders. Run `node scripts/check-serving-order.mjs` with Playwright Chromium installed to exercise the preparation sheet, task inbox, out-of-order links, scoring and triangle submissions on mobile and desktop. The browser harness uses synthetic data. The public browser suite intercepts the sign-up request and sends no real invitations.
