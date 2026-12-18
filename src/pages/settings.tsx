import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, Field, SectionTitle, Segmented, cx } from "@/components/ui";
import { backupAgeDays, findOverpaid, ledgerCounts, parseBackup, validateLedger } from "@/lib/backup";
import { downloadText, mergeCsvRows, parseTransactionsCsv, type CsvRow } from "@/lib/csv";
import { promptInstall, useInstallState } from "@/lib/install";
import { formatNumber } from "@/lib/money";
import { offlineReady } from "@/lib/offline";
import { listSnapshots, removeSnapshot } from "@/lib/safety";
import { useApp } from "@/lib/store";
import { listDaily, type VaultCopy } from "@/lib/vault";
import type { Lang, Ledger } from "@/lib/types";

type CsvPreview = { rows: CsvRow[]; name: string; added: number; skipped: number; newCategories: number; newWallets: number };

export default function SettingsPage() {
  const app = useApp();
  const { settings, ledger, lang, t } = app;
  const [params, setParams] = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);
  const importBtn = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState<{ ledger: Ledger; name: string } | null>(null);
  const [csvPending, setCsvPending] = useState<CsvPreview | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [daily, setDaily] = useState<VaultCopy[]>([]);
  const [snapTick, setSnapTick] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);

  const when = (ts: number) => new Date(ts).toLocaleString(lang === "en" ? "en-GB" : "bn-BD", { dateStyle: "medium", timeStyle: "short" });
  const counts = ledgerCounts(ledger);
  const install = useInstallState();
  const age = backupAgeDays(app.lastBackupAt);
  const overpaid = findOverpaid(ledger);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ledger/snapTick refresh localStorage list
  const snaps = useMemo(() => listSnapshots(), [ledger, snapTick]);

  useEffect(() => {
    let live = true;
    navigator.storage?.persisted?.().then((p) => { if (live) setPersisted(p); }, () => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => { void listDaily().then((d) => { if (live) setDaily(d); }); }, 1500);
    void listDaily().then((d) => { if (live) setDaily(d); });
    return () => { live = false; clearTimeout(timer); };
  }, [ledger]);

  useEffect(() => {
    const target = params.get("do");
    if (!target) return;
    const id = target === "import" ? "backup" : target;
    const timer = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setFlash(id);
      if (target === "import") importBtn.current?.focus({ preventScroll: true });
      setParams({}, { replace: true });
    }, 250);
    const off = setTimeout(() => setFlash(null), 2600);
    return () => { clearTimeout(timer); clearTimeout(off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setImportErrors([]);
    setPending(null);
    setCsvPending(null);
    if (fileRef.current) fileRef.current.value = "";
    if (f.size > 20_000_000) return setImportErrors([t("ফাইল অতিরিক্ত বড়", "File is too large")]);
    const text = await f.text();
    const looksJson = /^\s*[{[]/.test(text.replace(/^\uFEFF/, ""));
    if (/\.csv$/i.test(f.name) || (!looksJson && !/\.json$/i.test(f.name))) {
      const { rows, errors } = parseTransactionsCsv(text);
      if (errors.length) return setImportErrors(errors);
      const dry = mergeCsvRows(ledger, rows);
      return setCsvPending({ rows, name: f.name, added: dry.added, skipped: dry.skipped, newCategories: dry.newCategories, newWallets: dry.newWallets });
    }
    const { ledger: l, errors } = parseBackup(text);
    if (l) setPending({ ledger: l, name: f.name });
    else setImportErrors(errors);
  };

  const saveBackup = () => {
    app.exportBackup();
    app.toast(t("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন", "Backup downloaded — keep a copy outside this device"), { tone: "success" });
  };

  const restoreRaw = (raw: string, title: string) => {
    let parsed: unknown = null;
    try { parsed = JSON.parse(raw); } catch { /* handled below */ }
    if (!parsed || validateLedger(parsed).length) return app.toast(t("এই কপি সরাসরি ফেরানো যাবে না — ডাউনলোড করে রাখুন", "Cannot restore directly — download to inspect"), { tone: "error" });
    app.askConfirm({
      title,
      body: t("বর্তমান খাতা এই কপি দিয়ে বদলে যাবে। বর্তমানটিরও একটি নিরাপত্তা কপি রাখা হবে।", "Your current ledger will be replaced by this copy. A safety snapshot of the current ledger is saved first."),
      confirmLabel: t("ফিরিয়ে আনুন", "Restore"),
      onConfirm: () => { const r = app.replaceLedger(parsed as Ledger); app.toast(r.ok ? t("খাতা ফিরিয়ে আনা হয়েছে", "Ledger restored") : r.error, { tone: r.ok ? "success" : "error" }); },
    });
  };

  const ring = (id: string) => (flash === id ? "ring-2 ring-gold ring-offset-2 ring-offset-[var(--paper)] transition-shadow" : "");

  return (
    <div>
      <PageHeader scene="settings" title={t("সেটিংস", "Settings & Vault")} subtitle={t("খাতার যত্ন, ভাষা, কপি আর চেহারা", "Device privacy, language, theme & backup files")} />

      <Card className="overflow-hidden">
        <div className="flex items-start gap-3.5 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-primarysoft text-primary"><Icon name="device" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold leading-snug">{t("আপনার খাতা শুধু এই ডিভাইসে থাকে", "Your ledger stays strictly on this device")}</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">
              {t(
                "কোনো অ্যাকাউন্ট, সার্ভার বা সিঙ্ক নেই; একটি হিসাবও ইন্টারনেটে যায় না। তাই ফোন হারালে বা ব্রাউজারের ডেটা মুছলে খাতা ফেরানোর একমাত্র পথ আপনার রাখা ব্যাকআপ ফাইল।",
                "Zero accounts, servers, or cloud sync — not a single entry leaves your device. Keep a periodic JSON backup file to move or recover your ledger safely.",
              )}
            </p>
          </div>
        </div>
        <ul className="divide-y divide-line/70 border-t border-line/70 text-[14px]">
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="wifi-off" size={18} className="shrink-0 text-primary" />
            <span className="flex-1">
              {offlineReady()
                ? t("অ্যাপের সব ফাইল এই ডিভাইসে আছে — নেট ছাড়াই খুলবে", "All app files are cached locally — works 100% offline")
                : t("একবার খোলার পর অ্যাপ নিজেকে ডিভাইসে রেখে দেয়; এরপর নেট ছাড়াই চলে", "After first load, the app caches itself for complete offline use")}
            </span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="shield" size={18} className={cx("shrink-0", persisted ? "text-primary" : "text-goldink")} />
            <span className="flex-1">
              {persisted
                ? t("ব্রাউজার এই খাতাকে স্থায়ী জায়গা দিয়েছে — নিজে থেকে মুছবে না", "Persistent storage granted — browser won't auto-evict your ledger")
                : t("হোম স্ক্রিনে ইনস্টল করলে ব্রাউজার খাতাকে স্থায়ী জায়গা দেয়", "Install to Home Screen for persistent storage protection")}
            </span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="download" size={18} className={cx("shrink-0", age == null || age >= 14 ? "text-goldink" : "text-primary")} />
            <span className="num flex-1">
              {age == null
                ? t("এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি", "No backup file exported from this device yet")
                : age === 0
                  ? t("শেষ ব্যাকআপ ফাইল: আজ", "Last backup file: today")
                  : t(`শেষ ব্যাকআপ ফাইল: ${formatNumber(age)} দিন আগে`, `Last backup file: ${formatNumber(age)} days ago`)}
            </span>
          </li>
        </ul>
      </Card>

      <SectionTitle icon="sun">{t("ভাষা ও চেহারা", "Language & Appearance")}</SectionTitle>
      <Card className="space-y-5 p-4">
        <Field label={t("ভাষা · Language", "Language · ভাষা")}>
          <Segmented<Lang>
            value={lang}
            onChange={(v) => app.setSettings({ lang: v, digits: v })}
            options={[
              { value: "bn", label: "বাংলা" },
              { value: "en", label: "English" },
            ]}
          />
        </Field>
        <Field
          label={t("থিম", "Theme")}
          hint={t(
            "“সময়” মোডে ঢাকা সূর্যোদয়-সূর্যাস্ত ও আবহাওয়া অনুযায়ী পুরো অ্যাপের রং বদলায়; ম্যানুয়াল থিমেও হোমের আকাশ লাইভ থাকে।",
            "“Time” shifts the entire app palette with Dhaka's live sky & weather; in manual modes the home sky stays live while UI stays fixed.",
          )}
        >
          <Segmented
            value={settings.theme}
            onChange={(v) => app.setSettings({ theme: v })}
            options={[
              { value: "time", label: t("সময়", "Time") },
              { value: "light", label: t("দিন", "Light") },
              { value: "dark", label: t("রাত", "Dark") },
              { value: "system", label: t("অটো", "Auto") },
            ]}
          />
        </Field>
        <Field label={t("সংখ্যার ধরন", "Numerals")}>
          <Segmented
            value={settings.digits}
            onChange={(v) => app.setSettings({ digits: v })}
            options={[
              { value: "bn", label: "বাংলা ১২৩" },
              { value: "en", label: "English 123" },
            ]}
          />
        </Field>
      </Card>

      <div id="backup" className="scroll-mt-20">
        <SectionTitle icon="file">{t("ব্যাকআপ ফাইল", "Backup Files (JSON & CSV)")}</SectionTitle>
        <Card className={cx("space-y-3.5 p-4", ring("backup"))}>
          <p className="num text-[13.5px] leading-relaxed text-muted">
            {t(
              `খাতায় এখন ${formatNumber(counts.transactions)}টি লেনদেন, ${formatNumber(counts.wallets)}টি ওয়ালেট, ${formatNumber(counts.categories)}টি ক্যাটাগরি। অন্য ফোনে নিতে বা নিরাপদে রাখতে ফাইল নামিয়ে রাখুন।`,
              `Your ledger holds ${formatNumber(counts.transactions)} entries, ${formatNumber(counts.wallets)} wallets & ${formatNumber(counts.categories)} categories. Export anytime for safekeeping or moving devices.`,
            )}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button icon="download" onClick={saveBackup}>{t("পূর্ণ ব্যাকআপ নামান", "Download JSON Backup")}</Button>
            <Button variant="soft" icon="download" onClick={() => app.exportCsv()}>{t("লেনদেনের CSV নামান", "Export CSV")}</Button>
            <Button ref={importBtn} variant="outline" icon="upload" className="sm:col-span-2" onClick={() => fileRef.current?.click()}>{t("ফাইল থেকে খাতায় আনুন", "Import JSON or CSV File")}</Button>
          </div>
          <dl className="grid gap-1.5 rounded-[16px] bg-surface2/70 p-3 text-[13px] leading-snug">
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold">JSON</dt><dd className="text-muted">{t("পুরো খাতা — ওয়ালেট, বাকি, পরিশোধ, বাজেট, তালিকা। ফেরালে সব হুবহু ফিরে আসে।", "Complete ledger — wallets, dues, payments, budgets & bazar list. Restores byte-exact.")}</dd></div>
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold">CSV</dt><dd className="text-muted">{t("এক্সেলে খোলার মতো লেনদেনের তালিকা। আনলে শুধু নতুন লেনদেনগুলো যোগ হয়।", "Spreadsheet-ready transaction table. Importing skips duplicates automatically.")}</dd></div>
          </dl>
          <input ref={fileRef} type="file" accept="application/json,.json,text/csv,.csv" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} aria-label={t("ব্যাকআপ বা CSV ফাইল বেছে নিন", "Choose JSON or CSV file")} />

          {importErrors.length > 0 && (
            <div role="alert" className="rounded-[16px] bg-rosesoft p-4 text-rose">
              <p className="font-semibold">{t("ফাইলটি খাতায় আনা যাবে না", "Could not import file")}</p>
              <ul className="mt-1 list-disc pl-5 text-[13.5px]">{importErrors.map((e) => <li key={e}>{e}</li>)}</ul>
              <p className="mt-2 text-[13px] opacity-90">{t("খাতার কিছুই বদলায়নি।", "Your ledger was not modified.")}</p>
            </div>
          )}
          {pending && (() => {
            const c = ledgerCounts(pending.ledger);
            return (
              <div className="anim-rise rounded-[16px] border border-primary/40 bg-primarysoft p-4">
                <p className="text-[15.5px] font-semibold text-primary">{t("ফাইলে যা আছে", "File validated")} — “{pending.name}”</p>
                <p className="num mt-1 text-[14px] leading-relaxed">
                  {t(
                    `${formatNumber(c.transactions)}টি লেনদেন · ${formatNumber(c.wallets)}টি ওয়ালেট · ${formatNumber(c.categories)}টি ক্যাটাগরি · ${formatNumber(c.payments)}টি পরিশোধ।`,
                    `${formatNumber(c.transactions)} entries · ${formatNumber(c.wallets)} wallets · ${formatNumber(c.categories)} categories · ${formatNumber(c.payments)} payments.`,
                  )}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" icon="plus" onClick={() => { const r = app.mergeLedger(pending.ledger); app.toast(r.ok ? t("ব্যাকআপ খাতার সাথে মেলানো হয়েছে", "Backup merged into ledger") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); }}>{t("মিলিয়ে নিন", "Merge")}</Button>
                  <Button size="sm" variant="danger" icon="refresh" onClick={() => app.askConfirm({ title: t("পুরো খাতা বদলে দেবেন?", "Replace entire ledger?"), body: t("বর্তমান হিসাব সরে ফাইলের খাতা বসবে। বর্তমানটির একটি নিরাপত্তা কপি রাখা হবে।", "Current data will be replaced. A safety snapshot is kept first."), confirmLabel: t("বদলে দিন", "Replace"), danger: true, onConfirm: () => { const r = app.replaceLedger(pending.ledger); app.toast(r.ok ? t("খাতা ফাইল থেকে ফেরানো হয়েছে", "Ledger restored from file") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); } })}>{t("বদলে দিন", "Replace")}</Button>
                  <Button size="sm" variant="outline" onClick={() => setPending(null)}>{t("থাক", "Cancel")}</Button>
                </div>
              </div>
            );
          })()}
          {csvPending && (
            <div className="anim-rise rounded-[16px] border border-primary/40 bg-primarysoft p-4">
              <p className="text-[15.5px] font-semibold text-primary">CSV — “{csvPending.name}”</p>
              <p className="num mt-1 text-[14px] leading-relaxed">
                {t(
                  `${formatNumber(csvPending.rows.length)}টি সারি: ${formatNumber(csvPending.added)}টি নতুন যোগ হবে${csvPending.skipped > 0 ? `, ${formatNumber(csvPending.skipped)}টি ডুপ্লিকেট বাদ যাবে` : ""}।`,
                  `${formatNumber(csvPending.rows.length)} rows: ${formatNumber(csvPending.added)} new${csvPending.skipped > 0 ? `, ${formatNumber(csvPending.skipped)} duplicates skipped` : ""}.`,
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" icon="plus" disabled={csvPending.added === 0} onClick={() => { const r = app.importCsv(csvPending.rows); app.toast(r.ok ? t(`${formatNumber(r.added ?? 0)}টি লেনদেন খাতায় উঠেছে`, `Imported ${formatNumber(r.added ?? 0)} entries`) : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setCsvPending(null); }}>{t("খাতায় যোগ করুন", "Import rows")}</Button>
                <Button size="sm" variant="outline" onClick={() => setCsvPending(null)}>{t("থাক", "Cancel")}</Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {overpaid.length > 0 && (
        <div role="status" className="mt-4 flex items-start gap-3 rounded-[16px] bg-goldsoft p-4 text-goldink">
          <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
          <p className="num text-[14px] leading-relaxed">
            {t(`${formatNumber(overpaid.length)}টি লেনদেনে মূল পরিমাণের বেশি পরিশোধ লেখা আছে — বাকির খাতায় দেখে বাড়তি পরিশোধ বাতিল করুন।`, `${formatNumber(overpaid.length)} entries have payments exceeding total — review in Dues.`)}
          </p>
        </div>
      )}

      <div id="safety" className="scroll-mt-20">
        <SectionTitle icon="shield">{t("নিরাপত্তা কপি", "Local Safety Copies")}</SectionTitle>
        <Card className={cx("divide-y divide-line/70", ring("safety"))}>
          <p className="px-4 py-3 text-[13.5px] leading-relaxed text-muted">
            {t("ভুল হয়ে গেলে ফেরার পথ। এগুলোও এই ডিভাইসেই থাকে — ব্যাকআপ ফাইলের বিকল্প নয়।", "Automatic daily & pre-replace snapshots stored locally on this device.")}
          </p>
          {daily.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center gap-2.5 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold">{t("দিনের শেষ অবস্থা", "Daily auto-copy")}</p>
                <p className="num text-[12.5px] text-muted">{when(c.at)}</p>
              </div>
              <Button size="sm" variant="soft" icon="download" onClick={() => downloadText(`hishab-copy-${c.key.slice(4)}.json`, "application/json", c.raw)}>{t("নামান", "Save")}</Button>
              <Button size="sm" variant="outline" onClick={() => restoreRaw(c.raw, t("এই দিনের খাতা ফিরিয়ে আনবেন?", "Restore this daily copy?"))}>{t("ফিরিয়ে আনুন", "Restore")}</Button>
            </div>
          ))}
          {snaps.map((s) => (
            <div key={s.at} className="flex flex-wrap items-center gap-2.5 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold">{s.reason}</p>
                <p className="num text-[12.5px] text-muted">{when(s.at)}</p>
              </div>
              <Button size="sm" variant="soft" icon="download" onClick={() => downloadText(`hishab-safety-${new Date(s.at).toISOString().slice(0, 10)}.json`, "application/json", s.raw)}>{t("নামান", "Save")}</Button>
              <Button size="sm" variant="outline" onClick={() => restoreRaw(s.raw, t("এই নিরাপত্তা কপি ফিরিয়ে আনবেন?", "Restore this safety snapshot?"))}>{t("ফিরিয়ে আনুন", "Restore")}</Button>
              <Button size="sm" variant="ghost" onClick={() => { removeSnapshot(s.at); setSnapTick((v) => v + 1); }}>{t("মুছুন", "Delete")}</Button>
            </div>
          ))}
          {daily.length + snaps.length === 0 && (
            <p className="px-4 py-4 text-[14px] text-muted">{t("এখনো কোনো কপি জমেনি। খাতায় লেখা শুরু হলে প্রতিদিনের শেষ অবস্থা নিজে থেকেই রাখা হবে।", "No snapshots yet. Daily copies are saved automatically as you record entries.")}</p>
          )}
        </Card>
      </div>

      {install !== "installed" && (
        <div id="install" className="scroll-mt-20">
          <SectionTitle icon="smartphone">{t("হোম স্ক্রিনে রাখুন", "Install on Home Screen")}</SectionTitle>
          <Card className={cx("flex items-start gap-3 p-4", ring("install"))}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-primarysoft text-primary"><Icon name="smartphone" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold">{t("অ্যাপের মতো ব্যবহার করুন", "Use like a native app")}</p>
              {install === "promptable" ? (
                <>
                  <p className="text-[13.5px] leading-relaxed text-muted">{t("ইনস্টল করলে আলাদা আইকনে, পুরো স্ক্রিনে আর নেট ছাড়াই খুলবে।", "Opens full-screen from its own icon and works completely offline.")}</p>
                  <Button size="sm" className="mt-3" icon="download" onClick={() => promptInstall()}>{t("ইনস্টল করুন", "Install App")}</Button>
                </>
              ) : install === "ios" ? (
                <p className="text-[13.5px] leading-relaxed text-muted">{t("Safari-তে শেয়ার (⬆) বোতাম চেপে “Add to Home Screen” বেছে নিন।", "In Safari tap Share (⬆) and choose “Add to Home Screen”.")}</p>
              ) : (
                <p className="text-[13.5px] leading-relaxed text-muted">{t("ব্রাউজারের মেনু (⋮) থেকে “Install app” বা “Add to Home screen” বেছে নিন।", "Open your browser menu (⋮) and choose “Install app” or “Add to Home screen”.")}</p>
              )}
            </div>
          </Card>
        </div>
      )}

      <SectionTitle icon="book">{t("খাতার নিয়ম", "Accounting Rules")}</SectionTitle>
      <Card className="divide-y divide-line/70">
        {[
          ["shield", t("কোনো বিজ্ঞাপন, ট্র্যাকার, অ্যানালিটিক্স বা বাইরের স্ক্রিপ্ট নেই। অ্যাপ বাইরের কোনো ঠিকানায় যোগাযোগই করে না।", "Zero ads, trackers, or external API calls. Everything stays on your device.")],
          ["banknote", t("টাকা পয়সায় (পূর্ণসংখ্যা) রাখা হয়, তাই হিসাবে দশমিকের গোলমাল হয় না।", "All amounts are stored as integer poisha — zero floating-point rounding drift.")],
          ["receipt", t("মাসের খরচে বাকি ধরা হয়; ওয়ালেট কমে শুধু প্রকৃত পরিশোধে। স্থানান্তর আয়-খরচ নয়।", "Monthly expense counts credit purchases; wallets change only on actual payment. Transfers are neutral.")],
          ["pen", t("মুনশি ছোট একটি অফলাইন মডেল; খাতা বদলায় এমন কাজ আগে খসড়া দেখায় — আপনি নিশ্চিত না করলে কিছুই ওঠে না।", "Munshi runs 100% on-device and always drafts a voucher for your approval before modifying data.")],
        ].map(([i, txt]) => (
          <div key={txt} className="flex items-start gap-3 px-4 py-3.5"><Icon name={i} size={19} className="mt-0.5 shrink-0 text-primary" /><p className="text-[14.5px] leading-relaxed">{txt}</p></div>
        ))}
      </Card>

      <SectionTitle icon="alert">{t("বিপজ্জনক এলাকা", "Danger Zone")}</SectionTitle>
      <Card className="border-rose/40 p-4">
        <p className="text-[15px] font-semibold">{t("সব ডেটা মুছে নতুন করে শুরু", "Erase all data & start fresh")}</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{t("সব লেনদেন, ওয়ালেট, বাজেট মুছে শুরুর ওয়ালেট-ক্যাটাগরি ফিরবে। আগে একটি ব্যাকআপ ফাইল নামিয়ে নিন।", "Clears all entries and restores default wallets & categories. Download a backup first.")}</p>
        <Button
          variant="danger" size="sm" icon="trash" className="mt-3"
          onClick={() => app.askConfirm({
            title: t("সব ডেটা মুছবেন?", "Erase everything?"),
            body: t("খাতা সম্পূর্ণ খালি হবে। একটি নিরাপত্তা কপি এই ডিভাইসে থাকবে।", "Your ledger will be wiped clean. One safety snapshot will be kept locally."),
            typeToConfirm: t("রিসেট", "RESET"),
            confirmLabel: t("সব মুছুন", "Erase all"),
            danger: true,
            onConfirm: () => { app.resetAll(); app.toast(t("খাতা নতুন করে শুরু হয়েছে", "Ledger reset")); },
          })}
        >
          {t("রিসেট", "Reset")}
        </Button>
      </Card>

      <p className="mt-9 text-center text-[12.5px] leading-relaxed text-muted">
        {t("হিসাব ৩.৫ · আপনার টাকা, আপনার হিসাব, আপনার যন্ত্রে", "Hishab 3.5 · Your money, your ledger, on your device")}<br />
        {t("দিনলিপির আপন বোন — একটি ডায়েরি, অন্যটি হিসাবের খাতা", "Sister craft of Dinlipi — watercolor & ink personal ledger")}<br />
        FN Kothakoli · Cormorant Garamond · Hadi Rounded · Hind Siliguri · Tiro Bangla · Noto Serif Bengali
      </p>
    </div>
  );
}
