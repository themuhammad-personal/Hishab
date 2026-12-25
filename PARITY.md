# Android Parity Register

Source of truth: `main` at `97e9d3d2dba4ff65793a09379d88b0f744108454`.
Work branch: `android-native`. The web implementation is not to be redesigned or silently repaired.

## Verification Legend

- INVENTORIED: source contract identified, not a claim of native completion.
- IMPLEMENTED: native code exists; runtime or visual verification is recorded separately.
- VERIFIED: a named executable test or comparison passed.
- OPEN: incomplete or unverified. Exact screen parity requires actual screenshots.

## Pages And Controls (Source Inventory)

| Surface | Controls, states, features | Canonical source |
|---|---|---|
| Home | Live sky, greeting, Gregorian/Bengali date; total balance excluding archived wallets; wallet pockets; income, due, transfer, list quick actions; opening balance prompt; backup reminder/export; month switch; accrued income/expense and paid/unpaid; seven-day bars; dues totals; budget 80/100 warnings; frequent expense repeat; recent entries; empty and no-month-data states | `src/pages/home.tsx` |
| Transactions | Export current/all CSV; previous/next month; search title/party/note/category; all/expense/income/due tabs; category/wallet filters; current/all-month scope; reset filters; date groups; daily/filtered totals; row actions, edit, payment/history, delete and undo | `src/pages/transactions.tsx`, `src/components/TransactionRow.tsx` |
| Dues | Payable/receivable totals/counts; payable/receivable/all tabs; open/settled toggle; due-date ordering; partial progress; overdue/soon labels; edit; pay/receive; history; calendar reminder | `src/pages/dues.tsx` |
| Wallets | All active wallet balances; opening balances; transfer; per-wallet transfer/edit; cash/mobile/bank visuals; recent 12 transfers; cancel transfer confirmation; expand archived; unarchive; protect last active wallet | `src/pages/wallets.tsx`, `src/lib/store.tsx` |
| Shopping | Open/done sections; high/normal/low sorting; total estimates; quantity/unit; deadline; checkbox; edit; delete; convert once to an expense; prevent reopening live converted purchases | `src/pages/shopping.tsx` |
| Budget | Month switch; monthly limit edit/remove; ring/progress; inclusive-of-dues spending; 80/100 warnings that never block entries; previous-month copy; category limits; archived categories with spending remain visible | `src/pages/budget.tsx` |
| Reports | Month CSV; previous-month expense comparison; income/surplus/deficit; top-six plus other donut; largest-remainder shares; category item insight; seven-day bars; paid/unpaid and received/unreceived totals | `src/pages/reports.tsx` |
| Categories | Expense/income tabs; month switch; sort by spend/order; icon/name/count/amount; item insight; name/color/icon edit; archive confirmation; archived expansion and restore; protect last active category by kind | `src/pages/categories.tsx` |
| Settings | Bengali/English interface; digit preference; offline/storage explanation; last successful backup age; JSON/CSV export; strict file import preview; merge/replace confirmation; CSV duplicate/new-name counts; overpayment warnings; seven daily and three destructive-operation copies; restore/export/delete copies; time/light/dark/system; app rules; typed reset | `src/pages/settings.tsx` |
| Masthead | Menu; linked animated brand/logo; device-only indicator; backup explanation/action | `src/components/Shell.tsx` |
| Sidebar | All nine routes; current route; dates; due count; context-aware add; material shelf; settings/backup age; phone drawer dismiss/back/swipe and focus return | `src/components/Shell.tsx` |
| Dock | Home/entries/dues; selected name; due count; one context-aware new coin; Munshi seal; reserved bottom inset; haptics and coin rotation | `src/components/Shell.tsx` |

## Every Sheet And Dialog

| Sheet | Fields and actions |
|---|---|
| Entry | expense/income; amount and +50/+100/+500/+1000; exact quantity x unit price; title/history suggestions; category icon grid; date/today/yesterday; full/partial/unpaid; wallet with balance; party; due date; optional note; save; save another; edit preserves existing payment history; conversion links shopping item |
| Pay/Receive | remaining prefilled; full/half; wallet; date; note; before/after balances; overpayment rejection; negative balance warning; successful full payment ribbon |
| History | original/paid/remaining; ordered payments; cancel-payment confirmation; calendar .ics export |
| Transfer | from/to distinct active wallets; amount steps; date/note; before/after both balances; no income/expense effect |
| Wallet | cash/bkash/nagad/rocket/bank/custom; name; opening amount; palette; live material preview; save/archive |
| Category | kind on creation; name; grouped icon selector; suggested icon until manual pick; palette; save |
| Todo | title; exact milli quantity; unit; estimate; priority; category; optional deadline; save/edit |
| Budget | month/category; positive amount; remove as limit zero; integer threshold explanation |
| Insight | item title; sum; count; rounded average; share; empty state |
| Confirm | scrim/back/close; title/body; danger tone; optional typed confirmation; cancel/confirm |
| Toast | success/error/status; dismiss; optional undo/action; accessible announcement |

## Munshi Inventory

`assistant.ts`, `agent.ts`, `dialogue.ts`, `brain.ts`, `hybrid.ts`, `intent-model.ts`, `MunshiPanel.tsx`:

- Exact money, scaled Bengali number words, quantity, dates, notes, due dates, categories and wallets.
- Expense/income/credit/part-payment vouchers; edit/delete/undo; payment and payment cancellation.
- Transfers and cancellation; wallet create/rename/balance reconciliation/archive/restore.
- Category create/rename/archive/restore; shopping create/read/toggle/delete/convert; priority.
- Monthly/category budget/set/remove/copy; category and item queries; balances, spending, surplus, overdue and recent queries.
- Navigation, forms, search and filters; theme/digits/language; exports/import handoff; reminder; reset double confirmation; clear chat.
- One-turn missing-slot memory, last query scope, repeat last confirmed entry; pending voucher confirmation/cancellation/revision.
- Small model: char_wb 3-5 TF-IDF + int8 linear weights; learned confirmed phrasings at similarity 0.82.
- Big model: packaged `public/model/model_int8.onnx` and `vocab.json`; BanglaBERT normalization/WordPiece, CLS/SEP, max 64; int64 `input_ids` and `attention_mask`; `logits` in 32-label order.
- Big model is a second opinion below small confidence 0.5; log-probability ensemble weights 0.8/0.2. Monetary slots never come from model output.
- No mutation before explicit confirmation; preserve input and voucher on any save failure.

## Artwork, Fonts And Motion

- Canvas `src/scene/LiveSky.tsx`: 0.62 horizon, five-pigment sky, perspective water, solar disc, lunar phase/earthshine, stars, lit clouds and reflections, birds, mist, rain and touch ripples, paper tooth, edge pooling and lower fade. Stop offscreen/background and respect reduced motion.
- `clock.ts`, `daylight.ts`, `environment.ts`, `scene/palette.ts`: Dhaka SunCalc seasonal sunrise/set, lunar arc; deterministic 90-minute seasonal weather; continuous theme weights and contrast; four theme choices. No location/weather API.
- `material/scenes.tsx`: eight page still lifes plus Munshi desk and sidebar shelf, each background/object/warm-lit/live/glow layers. Transactions cashbox/receipt/pen/coins; dues scale/khero/tea; wallets leather/pouch/passbook; shopping basket/sack/spice jars; budget jars/clay bank; reports abacus/coin stacks/ruler; categories shelves/jars/tins/weights; settings safe/key/seal.
- `material/Sprite.tsx`: shared gradients/patterns/filters and all original symbols. Keep paths and source-generated layer assets, not replacement artwork.
- `Backdrop.tsx`, `PageBackdrop.tsx`: nine page-specific lower backgrounds and watercolour silhouettes; no people/faces/hands.
- `material/material.css`: reeded brass coins, guilloche invented notes, fibre, leather/stitch/snap, phone/passbook, red-cloth khero/thread, tray, receipt/stamp. Public textures: leather/desk AVIF and fibre WebP.
- Type: Hind Siliguri regular/semibold (Latin+Bengali subsets); Hadi Rounded page titles; FN Kothakoli wordmark; Cormorant Garamond English display; Tiro Bangla/Noto Serif Bengali money. Bundle converted fonts offline, retaining original outlines.
- Original SVG icon paths; grouped category icons; logo and PWA icons. Extract complete icon inventory from source rather than substituting Material icons.
- Motion: brand ink/mark/glint sequence; coin 420 ms; entry coin landing/ribbon 450 ms; drawer/sheet/page entrance; chart grows; balance beam/steam/beads/lamplight; sky continuous motion; reduced-motion handling.

## Verified Web Baseline Defects (Do Not Copy)

Baseline test execution: 169 total, 162 passed, 7 failed. Evidence is committed under `docs/android/`.

1. Todo-edit is parsed as todo-add; no corresponding draft variant exists.
2. Category insight command opens category editor instead.
3. Banglish navigation/query coverage incomplete (`baki khata kholo` first failing assertion).
4. `reviseWaitingDraft` is imported by tests but not exported/implemented.
5. Banglish `ar goto mashe?` is not resolved to the previous query scope.
6. `displayCatName`/`displayWalletName` are imported by tests but absent.
7. Test expects obsolete raster `public/scenes/*.webp`; current source uses layered SVG scene artwork. Do not invent replacement art just to satisfy an obsolete file assertion.
8. `store.tsx` commit publishes state before attempting localStorage and does not propagate disk failure; entry forms may close as successful. Confirmed by source; browser fault-injection still required.
9. CSP lacks `wasm-unsafe-eval`; WASM model initialization is incompatible with this policy. Source-confirmed; a real browser CSP reproduction remains to be recorded.
10. Number lexicon lacks `আড়াইশ`; negation, giving vs receiving, generic loan category and foreign-currency safety require dedicated native regressions and independent corpus evaluation.

## Android-Only Adaptations Allowed

Native system/navigation bars, BackHandler, IME/insets, Storage Access Framework, native sharing/calendar intents, app-private atomic storage and recovery copies. No INTERNET permission, WebView, JS execution engine, Capacitor or React Native. Production signing material must come only from GitHub Secrets.

## Acceptance Gate

This inventory is not a parity sign-off. See `ANDROID_REPORT.md` for executable evidence, native coverage and all open work. Never mark exact artwork, every assistant command, screenshot parity, emulator testing or production signing complete without the corresponding evidence.