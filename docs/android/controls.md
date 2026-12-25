# Source Control Trace

Generated from the unchanged web source. An inventory is not a runtime parity claim.

## src/components/Charts.tsx

- L19 `svg`: role="img" aria-label={`${label}: ${formatMoney(total)}`}
- L45 `div`: role="img" aria-label={tr("শেষ ৭ দিনের খরচ")}
- L53 `div`: title={`${formatMoney(d.amount)}`}

## src/components/Common.tsx

- L51 `button`: aria-label={tb("আগের মাস", "Previous month")} onClick={() => setMonth(shiftMonth(month, -1))}
- L54 `button`: onClick={() => setMonth(currentMonthKey())} disabled={isNow} aria-label={isNow ? tb(`${monthLabel(month)} — চলতি মাস`, `${monthLabel(month)} — this month`) : tb(`${monthLabel(month)} — চলতি মাসে ফিরুন`, `${monthLabel(month)} — back to this month`)}
- L63 `button`: aria-label={tb("পরের মাস", "Next month")} onClick={() => setMonth(shiftMonth(month, 1))}

## src/components/EntrySheet.tsx

- L166 `Sheet`: title={heading}
- L172 `Button`: onClick={() => submit(true)} aria-label={tb("সংরক্ষণ করে আরেকটি লিখুন", "Save and write another")}
- L173 `Button`: onClick={() => submit()}
- L177 `form`: onSubmit={(ev) => { ev.preventDefault(); submit(); }}
- L181 `div`: role="tablist" aria-label={tb("ধরন", "Type")}
- L183 `button`: role="tab" onClick={() => { haptic(); setKind(k); setCategoryId(null); }}
- L195 `AmountField`: label={amountLabel} onChange={setAmountText}
- L200 `button`: onClick={() => setUseCalc((v) => !v)}
- L206 `Field`: label={tb("মাপ", "Quantity")}
- L207 `TextInput`: onChange={(e) => setQty(e.target.value)}
- L209 `Field`: label={tb("একক", "Unit")}
- L210 `Select`: onChange={(e) => setUnit(e.target.value)}
- L215 `Field`: label={tb("একক দাম", "Unit price")}
- L216 `MoneyInput`: onChange={(e) => setUnitPrice(e.target.value)}
- L222 `Field`: label={tb("কী বাবদ", "What for")}
- L223 `TextInput`: onChange={(e) => setTitle(e.target.value)}
- L226 `span`: role="group" aria-label={tb("আগে লেখা", "Written before")}
- L228 `button`: onClick={() => pickSuggestion(h)}
- L234 `div`: role="radiogroup" aria-label={tb("ক্যাটাগরি", "Category")}
- L240 `button`: role="radio" onClick={() => { haptic(); setCategoryId(c.id); }}
- L253 `DateField`: label={tb("তারিখ", "Date")} onChange={setDate}
- L258 `Segmented`: onChange={(v) => { haptic(); setMode(v); }}
- L268 `Field`: label={income ? tb("এখন কত পেয়েছেন", "Received so far") : tb("এখন কত দিয়েছেন", "Paid so far")}
- L269 `MoneyInput`: onChange={(e) => setPaidText(e.target.value)}
- L273 `WalletPicker`: label={income ? tb("কোন ওয়ালেটে জমা", "Into which wallet") : tb("কোন ওয়ালেট থেকে", "From which wallet")} onChange={setWalletId}
- L277 `Field`: label={income ? tb("কার কাছে পাবেন", "Who owes you") : tb("কোন দোকান / কাকে দেবেন", "Shop / person you owe")}
- L278 `TextInput`: onChange={(e) => setParty(e.target.value)}
- L280 `Field`: label={income ? tb("কবে পাওয়ার কথা", "Expected by") : tb("কবে পরিশোধ করবেন", "To be paid by")}
- L281 `TextInput`: onChange={(e) => setDueDate(e.target.value)}
- L303 `Field`: label={income ? tb("কার কাছে পাবেন", "Who owes you") : tb("কোন দোকান / কাকে দেবেন", "Shop / person you owe")}
- L304 `TextInput`: onChange={(e) => setParty(e.target.value)}
- L306 `Field`: label={income ? tb("কবে পাওয়ার কথা", "Expected by") : tb("কবে পরিশোধ করবেন", "To be paid by")}
- L307 `TextInput`: onChange={(e) => setDueDate(e.target.value)}
- L313 `button`: onClick={() => setMore((v) => !v)}
- L320 `Field`: label={income ? tb("কার কাছ থেকে", "From whom") : tb("দোকান / ব্যক্তি", "Shop / person")}
- L321 `TextInput`: onChange={(e) => setParty(e.target.value)}
- L324 `Field`: label={tb("নোট", "Note")}
- L325 `TextArea`: onChange={(e) => setNote(e.target.value)}

## src/components/Icon.tsx

- L164 `span`: role="img" aria-label={lang === "en" ? "Hishab" : "হিসাব"}

## src/components/Munshi.tsx

- L31 `button`: onClick={() => { haptic(); openAssistant(); }} aria-label={label}
- L40 `button`: onClick={() => openAssistant()} aria-label={label}

## src/components/MunshiPanel.tsx

- L381 `div`: onClick={onClose}
- L382 `section`: role="dialog" aria-label={tr("মুনশি — হিসাবের সহকারী")}
- L393 `button`: onClick={newPage} aria-label={tr("নতুন পাতায় আলাপ শুরু করুন")} title={tr("নতুন পাতা")}
- L397 `button`: onClick={onClose} aria-label={tr("মুনশির খাতা বন্ধ করুন")}
- L407 `button`: onClick={() => setShowSkills((v) => !v)}
- L417 `button`: onClick={() => send(e)}
- L443 `Button`: onClick={() => confirmAll(m)}
- L450 `div`: role="status" aria-label={tr("মুনশি লিখছেন")}
- L462 `button`: onClick={() => send(c)}
- L465 `form`: onSubmit={(e) => { e.preventDefault(); send(input); }}
- L466 `textarea`: onChange={(e) => setInput(e.target.value)} aria-label={tr("মুনশিকে লিখুন")}
- L474 `button`: disabled={!input.trim() || thinking} aria-label={tr("পাঠান")}
- L513 `Button`: onClick={onCancel}
- L514 `Button`: onClick={onConfirm}

## src/components/Scene.tsx

- L19 `section`: aria-label={hello}

## src/components/Sheets.tsx

- L73 `Sheet`: title={income ? tr("টাকা পেলাম") : tr("বাকি পরিশোধ")}
- L77 `Button`: disabled={!valid || !walletId} onClick={submit}
- L81 `AmountField`: label={income ? tr("কত পেলেন") : tr("কত পরিশোধ করছেন")} onChange={setAmountText}
- L83 `Button`: onClick={() => setAmountText(poishaToInput(remaining))}
- L84 `Button`: onClick={() => setAmountText(poishaToInput(Math.floor(remaining / 2)))}
- L86 `WalletPicker`: label={income ? tr("কোন ওয়ালেটে জমা") : tr("কোন ওয়ালেট থেকে")} onChange={setWalletId}
- L87 `DateField`: label={tr("তারিখ")} onChange={setDate}
- L88 `Field`: label={tr("নোট (ঐচ্ছিক)")}
- L88 `TextInput`: onChange={(e) => setNote(e.target.value)}
- L125 `Sheet`: title={tr("পরিশোধের ইতিহাস")}
- L146 `button`: aria-label={tr("এই পরিশোধ বাতিল")} onClick={() => app.askConfirm({ title: tr("পরিশোধটি বাতিল করবেন?"), body: tr("{0} আবার বাকিতে ফিরে যাবে এবং {1}-এর ব্যালেন্স আগের অবস্থায় আসবে।", formatMoney(p.amount), wname(p.walletId)), confirmLabel: tr("বাতিল করুন"), danger: true, onConfirm: () => app.deletePayment(p.id), })}
- L164 `Button`: onClick={() => downloadText(`hishab-due-${tx.dueDate}.ics`, "text/calendar", dueIcs(`${income ? tr("পাওনা আদায়") : tr("বাকি পরিশোধ")}: ${tx.party || tx.title}`, tx.dueDate!, tr("বাকি {0} — হিসাব অ্যাপ", formatMoney(remaining))))}
- L200 `Sheet`: title={tr("ওয়ালেট স্থানান্তর")}
- L201 `Button`: onClick={submit} disabled={!amount || !toId || fromId === toId}
- L204 `AmountField`: label={tr("কত টাকা সরাবেন")} onChange={setAmountText}
- L205 `WalletPicker`: label={tr("কোথা থেকে")} onChange={(v) => { setFromId(v); if (v === toId) setToId(""); }}
- L207 `WalletPicker`: label={tr("কোথায়")} onChange={setToId}
- L208 `DateField`: label={tr("তারিখ")} onChange={setDate}
- L209 `Field`: label={tr("নোট (ঐচ্ছিক)")}
- L209 `TextInput`: onChange={(e) => setNote(e.target.value)}
- L239 `Sheet`: title={id ? tr("ওয়ালেট সম্পাদনা") : tr("নতুন ওয়ালেট")}
- L245 `Button`: onClick={() => { const r = app.setWalletArchived(id, true); if (!r.ok) return setError(r.error); app.toast(tr("ওয়ালেট আর্কাইভ হয়েছে")); app.closeSheet(); }}
- L255 `Button`: onClick={submit}
- L267 `Field`: label={tr("ধরন")}
- L268 `ChipRow`: onChange={(v) => { setType(v); if (!id && !name) setColor(WALLET_TYPES.find((t) => t.value === v)!.color); }}
- L270 `Field`: label={tr("নাম")}
- L270 `TextInput`: onChange={(e) => setName(e.target.value)}
- L271 `AmountField`: label={tr("প্রারম্ভিক ব্যালেন্স")} onChange={setOpening}
- L272 `Field`: label={tr("রং")}
- L272 `ColorPicker`: onChange={setColor}
- L282 `button`: aria-label={tr("রং {0}", c)} onClick={() => onChange(c)}
- L311 `Sheet`: title={id ? tr("ক্যাটাগরি সম্পাদনা") : tr("নতুন ক্যাটাগরি")}
- L311 `Button`: onClick={submit}
- L318 `Segmented`: onChange={setKind}
- L319 `Field`: label={tr("নাম")}
- L319 `TextInput`: onChange={(e) => setName(e.target.value)}
- L324 `div`: role="group" aria-label={tn(g.title)}
- L328 `button`: aria-label={i} onClick={() => { setIcon(i); setPicked(true); }}
- L338 `Field`: label={tr("রং")}
- L338 `ColorPicker`: onChange={setColor}
- L368 `Sheet`: title={id ? tr("আইটেম সম্পাদনা") : tr("কেনার তালিকায় যোগ")}
- L368 `Button`: onClick={submit}
- L369 `form`: onSubmit={(e) => { e.preventDefault(); submit(); }}
- L371 `Field`: label={tr("কী কিনতে হবে")}
- L371 `TextInput`: onChange={(e) => setTitle(e.target.value)}
- L373 `Field`: label={tb("পরিমাণ", "Quantity")}
- L373 `TextInput`: onChange={(e) => setQty(e.target.value)}
- L374 `Field`: label={tr("একক")}
- L374 `Select`: onChange={(e) => setUnit(e.target.value)}
- L376 `Field`: label={tr("আনুমানিক মোট দাম")}
- L376 `MoneyInput`: onChange={(e) => setEstimate(e.target.value)}
- L377 `Field`: label={tr("অগ্রাধিকার")}
- L378 `Segmented`: onChange={setPriority}
- L380 `Field`: label={tr("ক্যাটাগরি")}
- L381 `ChipRow`: onChange={setCategoryId}
- L383 `Field`: label={tr("কবের মধ্যে (ঐচ্ছিক)")}
- L383 `TextInput`: onChange={(e) => setDueDate(e.target.value)}
- L414 `Sheet`: title={cat ? tr("{0}-এর বাজেট", cat.name) : tr("মাসিক বাজেট")}
- L415 `Button`: onClick={remove}
- L415 `Button`: onClick={submit}
- L417 `AmountField`: label={tr("সীমা")} onChange={setText}
- L430 `Sheet`: title={tn(cat?.name) || tr("ক্যাটাগরি")}
- L469 `div`: onClick={close}
- L470 `div`: role="alertdialog" aria-label={c.title}
- L478 `Field`: label={tr("নিশ্চিত করতে “{0}” লিখুন", c.typeToConfirm)}
- L478 `TextInput`: onChange={(e) => setTyped(e.target.value)}
- L482 `Button`: onClick={close}
- L483 `Button`: disabled={locked} onClick={() => { const f = c.onConfirm; close(); f(); }}
- L501 `button`: onClick={() => { t.action!.run(); dismissToast(t.id); }}
- L504 `button`: aria-label={tr("বন্ধ")} onClick={() => dismissToast(t.id)}

## src/components/Shell.tsx

- L69 `Link`: onClick={onClose} aria-label={tb("হিসাব — হোমে যান", "Hishab — go home")}
- L78 `button`: onClick={onClose} aria-label={tb("সাইডবার বন্ধ করুন", "Close sidebar")}
- L86 `button`: onClick={add.run}
- L97 `nav`: aria-label={tb("প্রধান মেনু", "Main menu")}
- L101 `Link`: onClick={onClose}
- L108 `span`: aria-label={tb(`${formatNumber(dueCount)}টি খোলা বাকি`, `${formatNumber(dueCount)} open dues`)}
- L120 `Link`: onClick={onClose}
- L126 `span`: aria-label={tb("ব্যাকআপ নেওয়ার সময় হয়েছে", "Time to take a backup")}
- L206 `div`: onClick={close}
- L207 `aside`: role="dialog" aria-label={tb("সাইডবার", "Sidebar")}
- L236 `button`: onClick={() => setMenuOpen(true)} aria-label={tb("সাইডবার খুলুন", "Open sidebar")}
- L242 `Link`: aria-label={tb("হিসাব — হোমে যান", "Hishab — go home")}
- L246 `button`: onClick={explain} aria-label={due ? tb("ডেটা শুধু এই ডিভাইসে — ব্যাকআপ নেওয়ার সময় হয়েছে", "Data is only on this device — time to back up") : tb("ডেটা শুধু এই ডিভাইসে সংরক্ষিত", "Data is stored only on this device")}
- L276 `Link`: aria-label={label} onClick={() => haptic(6)}
- L291 `nav`: aria-label={tb("নিচের মেনু", "Bottom bar")}
- L298 `button`: onClick={(e) => { haptic(); spinCoin(e.currentTarget); add.run(); }} aria-label={add.label}
- L371 `div`: aria-label={tb("হিসাব খোলা হচ্ছে", "Opening your books")}

## src/components/TransactionRow.tsx

- L35 `button`: onClick={() => expandable && setOpen((v) => !v)}
- L66 `Button`: onClick={() => app.openSheet({ type: "entry", txId: tx.id })}
- L68 `Button`: onClick={() => app.openSheet({ type: "pay", txId: tx.id })}
- L70 `Button`: onClick={() => app.openSheet({ type: "history", txId: tx.id })}
- L71 `Button`: onClick={() => app.askConfirm({ title: tr("লেনদেনটি মুছবেন?"), body: pays.length ? tr("এর পরিশোধগুলোও ওয়ালেট ব্যালেন্স থেকে বাদ যাবে। চাইলে পরে ফিরিয়ে আনা যাবে।") : tr("চাইলে কিছুক্ষণের মধ্যে ফিরিয়ে আনতে পারবেন।"), confirmLabel: tr("মুছুন"), danger: true, onConfirm: () => app.deleteTransaction(tx.id), })}

## src/components/material/index.tsx

- L88 `section`: aria-label={label}

## src/components/ui.tsx

- L68 `button`: aria-label={label} title={label}
- L228 `input`: onChange={(e) => onChange(e.target.value)}
- L235 `button`: onClick={() => onChange("")} aria-label={tb("পরিমাণ মুছুন", "Clear amount")}
- L239 `div`: role="group" aria-label={tb("দ্রুত যোগ", "Quick add")}
- L241 `button`: onClick={() => bump(n)}
- L258 `div`: role="radiogroup" aria-label={label}
- L266 `button`: role="radio" onClick={() => { haptic(); onChange(w.id); }}
- L289 `button`: onClick={() => { haptic(); onChange(d); }}
- L293 `Field`: label={label}
- L297 `TextInput`: onChange={(e) => onChange(e.target.value)} aria-label={value ? `${label}: ${formatDate(value, true)}` : label}
- L307 `button`: role="tab" onClick={() => onChange(o.value)}
- L332 `button`: onClick={() => onChange(o.value)}
- L445 `div`: onClick={onClose}
- L468 `IconButton`: label={tb("বন্ধ করুন", "Close")} onClick={onClose}

## src/pages/budget.tsx

- L35 `PageHeader`: title={tr("বাজেট")}
- L53 `Button`: onClick={() => app.openSheet({ type: "budget", monthKey: month })}
- L61 `Button`: onClick={() => app.openSheet({ type: "budget", monthKey: month })}
- L62 `Button`: onClick={copyPrev}
- L83 `button`: onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })}
- L99 `button`: onClick={() => app.openSheet({ type: "budget", monthKey: month, categoryId: c.id })}

## src/pages/categories.tsx

- L23 `PageHeader`: title={tb("ক্যাটাগরি", "Categories")}
- L24 `Segmented`: onChange={setKind}
- L31 `button`: onClick={() => s && app.openSheet({ type: "insight", categoryId: c.id })} aria-label={tr("{0} — আইটেম অনুযায়ী দেখুন", c.name)}
- L44 `IconButton`: label={tr("{0} সম্পাদনা", c.name)} onClick={() => app.openSheet({ type: "category", id: c.id })}
- L45 `IconButton`: label={tr("{0} আর্কাইভ", c.name)} onClick={() => app.askConfirm({ title: tr("“{0}” আর্কাইভ করবেন?", c.name), body: tr("পুরোনো লেনদেন ও রিপোর্ট অক্ষত থাকবে। নতুন এন্ট্রিতে এটি আর দেখা যাবে না; চাইলে ফিরিয়ে আনা যায়।"), confirmLabel: tr("আর্কাইভ"), onConfirm: () => { const r = app.setCategoryArchived(c.id, true); if (!r.ok) app.toast(r.error, { tone: "error" }); }, })}
- L56 `EmptyState`: title={tr("কোনো ক্যাটাগরি নেই")}
- L60 `button`: onClick={() => setShowArchived((v) => !v)}
- L66 `Button`: onClick={() => app.setCategoryArchived(c.id, false)}

## src/pages/dues.tsx

- L35 `PageHeader`: title={tr("বাকির খাতা")}
- L51 `Segmented`: onChange={setTab}
- L63 `EmptyState`: title={settled ? tr("এখনো কোনো বাকি শোধ হয়নি") : tab === "receivable" ? tr("কারো কাছে পাওনা নেই") : tab === "payable" ? tr("কোনো দেনা নেই — দারুণ!") : tr("কোনো খোলা বাকি নেই")}
- L74 `button`: onClick={() => setSettled((v) => !v)}
- L124 `button`: onClick={() => app.openSheet({ type: "history", txId: tx.id })}
- L128 `Button`: aria-label={tr("সম্পাদনা")} onClick={() => app.openSheet({ type: "entry", txId: tx.id })}
- L129 `Button`: onClick={() => app.openSheet({ type: "pay", txId: tx.id })}

## src/pages/home.tsx

- L73 `LeatherWallet`: label={tb(`হাতে আছে ${formatMoney(balance)}`, `In hand ${formatMoney(balance)}`)}
- L83 `Link`: aria-label={`${tn(w.name)}: ${formatMoney(bal)}`}
- L97 `div`: role="group" aria-label={tb("দ্রুত কাজ", "Quick actions")}
- L104 `button`: onClick={run}
- L134 `Button`: onClick={saveBackup}
- L176 `div`: role="img" aria-label={tb(`গত ৭ দিনে মোট খরচ ${formatMoney(weekTotal)}, আজ ${formatMoney(week[6].amount)}`, `Spent ${formatMoney(weekTotal)} in the last 7 days, ${formatMoney(week[6].amount)} today`)}
- L251 `button`: aria-label={tb(`${t.title} আবার লিখুন, গতবার ${formatMoney(t.amount)}`, `Write ${t.title} again, last time ${formatMoney(t.amount)}`)} onClick={() => app.openSheet({ type: "entry", kind: "expense", prefill: { title: t.title, amount: t.amount, categoryId: t.categoryId } })}
- L272 `EmptyState`: title={tb("প্রথম হিসাবটা লিখে ফেলুন", "Write your first entry")}
- L291 `EmptyState`: title={tb("এ মাসে এখনো কিছু লেখা হয়নি", "Nothing written this month yet")}

## src/pages/reports.tsx

- L43 `PageHeader`: title={tr("রিপোর্ট")}
- L46 `IconButton`: label={tr("এ মাসের CSV")} onClick={() => downloadText(`hishab-${month}.csv`, "text/csv", transactionsCsv(ledger, derived, month))}
- L51 `EmptyState`: title={tr("এ মাসে দেখানোর মতো কিছু নেই")}
- L75 `Donut`: label={tr("মোট খরচ")}
- L79 `button`: disabled={sl.id === "other"} onClick={() => sl.id && app.openSheet({ type: "insight", categoryId: sl.id })}
- L113 `Button`: onClick={() => downloadText(`hishab-${month}.csv`, "text/csv", transactionsCsv(ledger, derived, month))}

## src/pages/settings.tsx

- L112 `PageHeader`: title={tr("সেটিংস")}
- L115 `Field`: label="ভাষা · Language"
- L116 `Segmented`: onChange={(v) => { app.setSettings({ lang: v, digits: v }); app.toast(v === "en" ? "The app is now in English" : "অ্যাপ এখন বাংলায়", { tone: "success" }); }}
- L156 `Button`: onClick={saveBackup}
- L157 `Button`: onClick={() => app.exportCsv()}
- L158 `Button`: onClick={() => fileRef.current?.click()}
- L164 `input`: onChange={(e) => onFile(e.target.files?.[0])} aria-label={tr("ব্যাকআপ বা CSV ফাইল বেছে নিন")}
- L181 `Button`: onClick={() => { const r = app.mergeLedger(pending.ledger); app.toast(r.ok ? tr("ব্যাকআপ খাতার সাথে মেলানো হয়েছে") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); }}
- L182 `Button`: onClick={() => app.askConfirm({ title: tr("পুরো খাতা বদলে দেবেন?"), body: tr("এই ডিভাইসের বর্তমান সব হিসাব সরে গিয়ে ফাইলের খাতা বসবে। বর্তমানটির একটি নিরাপত্তা কপি রাখা হবে।"), confirmLabel: tr("বদলে দিন"), danger: true, onConfirm: () => { const r = app.replaceLedger(pending.ledger); app.toast(r.ok ? tr("খাতা ফাইল থেকে ফেরানো হয়েছে") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); } })}
- L183 `Button`: onClick={() => setPending(null)}
- L199 `Button`: disabled={csvPending.added === 0} onClick={() => { const r = app.importCsv(csvPending.rows); app.toast(r.ok ? tr("{0}টি লেনদেন খাতায় উঠেছে", formatNumber(r.added ?? 0)) : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setCsvPending(null); }}
- L200 `Button`: onClick={() => setCsvPending(null)}
- L226 `Button`: aria-label={tr("{0}-এর কপি নামান", when(c.at))} onClick={() => downloadText(`hishab-copy-${c.key.slice(4)}.json`, "application/json", c.raw)}
- L227 `Button`: onClick={() => restoreRaw(c.raw, tr("এই দিনের খাতা ফিরিয়ে আনবেন?"))}
- L236 `Button`: aria-label={tr("{0} — কপি নামান", s.reason)} onClick={() => downloadText(`hishab-safety-${new Date(s.at).toISOString().slice(0, 10)}.json`, "application/json", s.raw)}
- L237 `Button`: onClick={() => restoreRaw(s.raw, tr("এই নিরাপত্তা কপি ফিরিয়ে আনবেন?"))}
- L238 `Button`: aria-label={tr("{0} — কপি মুছুন", s.reason)} onClick={() => { removeSnapshot(s.at); setSnapTick((t) => t + 1); }}
- L248 `Field`: label={tr("থিম")}
- L249 `Segmented`: onChange={(v) => app.setSettings({ theme: v })}
- L254 `Field`: label={tr("সংখ্যার ধরন")}
- L255 `Segmented`: onChange={(v) => app.setSettings({ digits: v })}
- L269 `Button`: onClick={() => promptInstall()}
- L297 `Button`: onClick={() => app.askConfirm({ title: tr("সব ডেটা মুছবেন?"), body: tr("খাতা সম্পূর্ণ খালি হবে। একটি নিরাপত্তা কপি এই ডিভাইসে থাকবে, তবে ব্যাকআপ ফাইল না থাকলে সেটাই শেষ ভরসা।"), typeToConfirm: tr("রিসেট"), confirmLabel: tr("সব মুছুন"), danger: true, onConfirm: () => { app.resetAll(); app.toast(tr("খাতা নতুন করে শুরু হয়েছে")); } })}

## src/pages/shopping.tsx

- L22 `PageHeader`: title={tr("কেনার তালিকা")}
- L24 `EmptyState`: title={tr("তালিকা ফাঁকা")}
- L24 `Button`: onClick={() => app.openSheet({ type: "todo" })}
- L46 `button`: role="checkbox" aria-label={t.done ? tr("{0} আবার খোলা করুন", t.title) : tr("{0} কেনা হয়েছে", t.title)} onClick={() => app.toggleTodo(t.id)} disabled={converted}
- L69 `Button`: onClick={() => app.openSheet({ type: "entry", todoId: t.id })}
- L70 `IconButton`: label={tr("সম্পাদনা")} onClick={() => app.openSheet({ type: "todo", id: t.id })}
- L71 `IconButton`: label={tr("সরান")} onClick={() => app.deleteTodo(t.id)}
- L77 `Button`: onClick={() => app.openSheet({ type: "entry", todoId: t.id })}
- L78 `IconButton`: label={tr("সরান")} onClick={() => app.deleteTodo(t.id)}

## src/pages/transactions.tsx

- L68 `PageHeader`: title={tr("লেনদেন")}
- L71 `IconButton`: label={scope === "month" ? tr("এ মাসের লেনদেন CSV ফাইলে নামান") : tr("সব লেনদেন CSV ফাইলে নামান")} onClick={() => app.exportCsv(scope === "month" ? month : undefined)}
- L78 `TextInput`: onChange={(e) => setQ(e.target.value)} aria-label={tr("লেনদেন খুঁজুন")}
- L80 `button`: aria-label={tr("ক্যাটাগরি ও ওয়ালেট দিয়ে ছাঁকুন")} onClick={() => setShowFilters((v) => !v)}
- L89 `Segmented`: onChange={setFilter}
- L97 `Select`: onChange={(e) => setCat(e.target.value)} aria-label={tr("ক্যাটাগরি")}
- L101 `Select`: onChange={(e) => setWallet(e.target.value)} aria-label={tr("ওয়ালেট")}
- L105 `button`: onClick={() => setScope(scope === "month" ? "all" : "month")}
- L120 `EmptyState`: title={filtering ? tr("কিছু পাওয়া যায়নি") : scope === "month" ? tr("এ মাসের পাতা সাদা") : tr("খাতায় এখনো কিছু লেখা নেই")}
- L124 `Button`: onClick={() => { setQ(""); setCat(""); setWallet(""); setFilter("all"); }}
- L130 `section`: aria-label={formatDateLong(date)}

## src/pages/wallets.tsx

- L25 `PageHeader`: title={tr("ওয়ালেট")}
- L28 `LeatherWallet`: label={tr("মোট ব্যালেন্স")}
- L32 `button`: onClick={() => app.openSheet({ type: "transfer" })} disabled={active.length < 2}
- L51 `IconButton`: label={tr("{0} থেকে স্থানান্তর", w.name)} onClick={() => app.openSheet({ type: "transfer", from: w.id })}
- L52 `IconButton`: label={tr("{0} সম্পাদনা", w.name)} onClick={() => app.openSheet({ type: "wallet", id: w.id })}
- L61 `EmptyState`: title={tr("এখনো কোনো স্থানান্তর নেই")}
- L72 `IconButton`: label={tr("স্থানান্তর বাতিল")} onClick={() => app.askConfirm({ title: tr("স্থানান্তরটি বাতিল করবেন?"), body: tr("দুই ওয়ালেটের ব্যালেন্স আগের অবস্থায় ফিরবে।"), confirmLabel: tr("বাতিল"), danger: true, onConfirm: () => app.deleteTransfer(t.id) })}
- L83 `button`: onClick={() => setShowArchived((v) => !v)}
- L89 `Button`: onClick={() => app.setWalletArchived(w.id, false)}

## src/scene/LiveSky.tsx

- L600 `canvas`: role="img" aria-label={describe(moment.light)}

