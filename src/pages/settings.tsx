import { getLang, tb, tr } from "@/lib/i18n";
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
import { bigModelDownloaded } from "@/lib/big-model-status";
import { listSnapshots, removeSnapshot } from "@/lib/safety";
import { useApp } from "@/lib/store";
import { listDaily, type VaultCopy } from "@/lib/vault";
import type { Ledger } from "@/lib/types";

type CsvPreview = { rows: CsvRow[]; name: string; added: number; skipped: number; newCategories: number; newWallets: number };

const when = (t: number) => new Date(t).toLocaleString(getLang() === "en" ? "en-GB" : "bn-BD", { dateStyle: "medium", timeStyle: "short" });

export default function SettingsPage() {
  const app = useApp();
  const { settings, ledger } = app;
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

  const counts = ledgerCounts(ledger);
  const install = useInstallState();
  const age = backupAgeDays(app.lastBackupAt);
  const overpaid = findOverpaid(ledger);
  // re-read whenever the ledger changes (a replace creates a snapshot) or one is removed below
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ledger/snapTick are refresh triggers, not inputs
  const snaps = useMemo(() => listSnapshots(), [ledger, snapTick]);

  useEffect(() => {
    let live = true;
    navigator.storage?.persisted?.().then((p) => { if (live) setPersisted(p); }, () => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    let live = true;
    // the second copy is written a moment after each change
    const t = setTimeout(() => { void listDaily().then((d) => { if (live) setDaily(d); }); }, 1500);
    void listDaily().then((d) => { if (live) setDaily(d); });
    return () => { live = false; clearTimeout(t); };
  }, [ledger]);

  // মুনশি (or a shortcut) can send the user straight to one section
  useEffect(() => {
    const target = params.get("do");
    if (!target) return;
    const id = target === "import" ? "backup" : target;
    const t = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setFlash(id);
      if (target === "import") importBtn.current?.focus({ preventScroll: true });
      setParams({}, { replace: true });
    }, 250);
    const off = setTimeout(() => setFlash(null), 2600);
    return () => { clearTimeout(t); clearTimeout(off); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per arrival with ?do=
  }, []);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setImportErrors([]);
    setPending(null);
    setCsvPending(null);
    if (fileRef.current) fileRef.current.value = "";
    if (f.size > 20_000_000) return setImportErrors([tr("ফাইল অতিরিক্ত বড়")]);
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
    app.toast(tr("ব্যাকআপ ফাইল নামানো হয়েছে — ফোনের বাইরেও একটি কপি রাখুন"), { tone: "success" });
  };

  const restoreRaw = (raw: string, title: string) => {
    let parsed: unknown = null;
    try { parsed = JSON.parse(raw); } catch { /* handled below */ }
    if (!parsed || validateLedger(parsed).length) return app.toast(tr("এই কপি সরাসরি ফেরানো যাবে না — ডাউনলোড করে রাখুন"), { tone: "error" });
    app.askConfirm({
      title, body: tr("বর্তমান খাতা এই কপি দিয়ে বদলে যাবে। বর্তমানটিরও একটি নিরাপত্তা কপি রাখা হবে, তাই ফেরার পথ থাকবে।"), confirmLabel: tr("ফিরিয়ে আনুন"),
      onConfirm: () => { const r = app.replaceLedger(parsed as Ledger); app.toast(r.ok ? tr("খাতা ফিরিয়ে আনা হয়েছে") : r.error, { tone: r.ok ? "success" : "error" }); },
    });
  };

  const ring = (id: string) => (flash === id ? "ring-2 ring-gold ring-offset-2 ring-offset-[var(--paper)] transition-shadow" : "");

  return (
    <div>
      <PageHeader scene="settings" title={tr("সেটিংস")} subtitle={tr("খাতার যত্ন, কপি আর চেহারা")} />

      <Card className="mb-4 p-4">
        <Field label="ভাষা · Language">
          <Segmented
            value={settings.lang}
            onChange={(v) => { app.setSettings({ lang: v, digits: v }); app.toast(v === "en" ? "The app is now in English" : "অ্যাপ এখন বাংলায়", { tone: "success" }); }}
            options={[{ value: "bn", label: "বাংলা" }, { value: "en", label: "English" }]}
          />
        </Field>
      </Card>

      {/* where the data lives — said first, because everything else on this page follows from it */}
      <Card className="overflow-hidden">
        <div className="flex items-start gap-3.5 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-primarysoft text-primary"><Icon name="device" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold leading-snug">{tr("আপনার খাতা শুধু এই ডিভাইসে থাকে")}</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-muted">{tr("কোনো অ্যাকাউন্ট, সার্ভার বা সিঙ্ক নেই; একটি হিসাবও ইন্টারনেটে যায় না। তাই খাতার দায়িত্বও এই ডিভাইসের: ফোন হারালে, অ্যাপ বা ব্রাউজারের ডেটা মুছলে খাতা ফেরানোর একমাত্র পথ আপনার রাখা")}{" "}<b className="text-ink">{tr("ব্যাকআপ ফাইল")}</b>।</p>
          </div>
        </div>
        <ul className="divide-y divide-line/70 border-t border-line/70 text-[14px]">
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="wifi-off" size={18} className="shrink-0 text-primary" />
            <span className="flex-1">{offlineReady() ? tr("অ্যাপের সব ফাইল এই ডিভাইসে আছে — নেট ছাড়াই খুলবে") : tr("একবার খোলার পর অ্যাপ নিজেকে ডিভাইসে রেখে দেয়; এরপর নেট ছাড়াই চলে")}</span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="sparkle" size={18} className="shrink-0 text-primary" />
            <span className="flex-1">{bigModelDownloaded()
              ? tr("মুনশির বড় মডেল এই ডিভাইসে নামানো আছে — কঠিন বাক্যে অফলাইনেও দ্বিতীয় মত দেয়")
              : tr("মুনশির বড় মডেল এখনো নামানো হয়নি — কঠিন বাক্য এলে একবার নামবে (প্রায় ১৯ MB), তারপর অফলাইনেও চলবে")}</span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="shield" size={18} className={cx("shrink-0", persisted ? "text-primary" : "text-goldink")} />
            <span className="flex-1">{persisted ? tr("ব্রাউজার এই খাতাকে স্থায়ী জায়গা দিয়েছে — নিজে থেকে মুছবে না") : tr("হোম স্ক্রিনে ইনস্টল করলে ব্রাউজার খাতাকে স্থায়ী জায়গা দেয়")}</span>
          </li>
          <li className="flex items-center gap-3 px-4 py-3">
            <Icon name="download" size={18} className={cx("shrink-0", age == null || age >= 14 ? "text-goldink" : "text-primary")} />
            <span className="num flex-1">{age == null ? tr("এই ডিভাইস থেকে এখনো কোনো ব্যাকআপ ফাইল নেওয়া হয়নি") : age === 0 ? tr("শেষ ব্যাকআপ ফাইল: আজ") : tr("শেষ ব্যাকআপ ফাইল: {0} দিন আগে", formatNumber(age))}</span>
          </li>
        </ul>
      </Card>

      <div id="backup" className="scroll-mt-20">
        <SectionTitle icon="file">{tb("ব্যাকআপ ফাইল", "Backup file")}</SectionTitle>
        <Card className={cx("space-y-3.5 p-4", ring("backup"))}>
          <p className="num text-[13.5px] leading-relaxed text-muted">
            {tr("খাতায় এখন")}{" "}{formatNumber(counts.transactions)}{tr("টি লেনদেন,")}{" "}{formatNumber(counts.wallets)}{tr("টি ওয়ালেট,")}{" "}{formatNumber(counts.categories)}{tr("টি ক্যাটাগরি। অন্য ফোনে নিতে বা নিরাপদে রাখতে ফাইল নামিয়ে ড্রাইভ, ইমেইল বা পেনড্রাইভে রেখে দিন।")}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Button icon="download" onClick={saveBackup}>{tr("পূর্ণ ব্যাকআপ নামান")}</Button>
            <Button variant="soft" icon="download" onClick={() => app.exportCsv()}>{tr("লেনদেনের CSV নামান")}</Button>
            <Button ref={importBtn} variant="outline" icon="upload" className="sm:col-span-2" onClick={() => fileRef.current?.click()}>{tr("ফাইল থেকে খাতায় আনুন")}</Button>
          </div>
          <dl className="grid gap-1.5 rounded-[16px] bg-surface2/70 p-3 text-[13px] leading-snug">
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold">JSON</dt><dd className="text-muted">{tr("পুরো খাতা — ওয়ালেট, বাকি, পরিশোধ, বাজেট, তালিকা। ফেরালে সব হুবহু ফিরে আসে।")}</dd></div>
            <div className="flex gap-2"><dt className="w-12 shrink-0 font-semibold">CSV</dt><dd className="text-muted">{tr("এক্সেলে খোলার মতো লেনদেনের তালিকা। আনলে শুধু নতুন লেনদেনগুলো যোগ হয়।")}</dd></div>
          </dl>
          <input ref={fileRef} type="file" accept="application/json,.json,text/csv,.csv" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} aria-label={tr("ব্যাকআপ বা CSV ফাইল বেছে নিন")} />

          {importErrors.length > 0 && (
            <div role="alert" className="rounded-[16px] bg-rosesoft p-4 text-rose">
              <p className="font-semibold">{tr("ফাইলটি খাতায় আনা যাবে না")}</p>
              <ul className="mt-1 list-disc pl-5 text-[13.5px]">{importErrors.map((e) => <li key={e}>{e}</li>)}</ul>
              <p className="mt-2 text-[13px] opacity-90">{tr("খাতার কিছুই বদলায়নি।")}</p>
            </div>
          )}
          {pending && (() => {
            const c = ledgerCounts(pending.ledger);
            return (
              <div className="anim-rise rounded-[16px] border border-primary/40 bg-primarysoft p-4">
                <p className="text-[15.5px] font-semibold text-primary">{tr("ফাইলে যা আছে — “")}{pending.name}”</p>
                <p className="num mt-1 text-[14px] leading-relaxed">{formatNumber(c.transactions)}{tr("টি লেনদেন ·")}{" "}{formatNumber(c.wallets)}{tr("টি ওয়ালেট ·")}{" "}{formatNumber(c.categories)}{tr("টি ক্যাটাগরি ·")}{" "}{formatNumber(c.payments)}{tr("টি পরিশোধ। ফাইলটি পুরোপুরি যাচাই হয়েছে।")}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted"><b className="text-ink">{tr("মিলিয়ে নিন")}</b>{" "}{tr("— এই খাতার সাথে যোগ হবে, কিছু হারাবে না।")}{" "}<b className="text-ink">{tr("বদলে দিন")}</b>{" "}{tr("— এই খাতা সরে ফাইলের খাতা বসবে (আগেরটির নিরাপত্তা কপি থাকবে)।")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" icon="plus" onClick={() => { const r = app.mergeLedger(pending.ledger); app.toast(r.ok ? tr("ব্যাকআপ খাতার সাথে মেলানো হয়েছে") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); }}>{tr("মিলিয়ে নিন")}</Button>
                  <Button size="sm" variant="danger" icon="refresh" onClick={() => app.askConfirm({ title: tr("পুরো খাতা বদলে দেবেন?"), body: tr("এই ডিভাইসের বর্তমান সব হিসাব সরে গিয়ে ফাইলের খাতা বসবে। বর্তমানটির একটি নিরাপত্তা কপি রাখা হবে।"), confirmLabel: tr("বদলে দিন"), danger: true, onConfirm: () => { const r = app.replaceLedger(pending.ledger); app.toast(r.ok ? tr("খাতা ফাইল থেকে ফেরানো হয়েছে") : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); } })}>{tr("বদলে দিন")}</Button>
                  <Button size="sm" variant="outline" onClick={() => setPending(null)}>{tr("থাক")}</Button>
                </div>
              </div>
            );
          })()}
          {csvPending && (
            <div className="anim-rise rounded-[16px] border border-primary/40 bg-primarysoft p-4">
              <p className="text-[15.5px] font-semibold text-primary">{tr("CSV-তে যা আছে — “")}{csvPending.name}”</p>
              <p className="num mt-1 text-[14px] leading-relaxed">
                {formatNumber(csvPending.rows.length)}{tr("টি সারি:")}{" "}{formatNumber(csvPending.added)}{tr("টি নতুন লেনদেন যোগ হবে")}
                {csvPending.skipped > 0 && <>, {formatNumber(csvPending.skipped)}{tr("টি আগে থেকেই খাতায় আছে বলে বাদ যাবে")}</>}
                {csvPending.newCategories > 0 && <>, {formatNumber(csvPending.newCategories)}{tr("টি নতুন ক্যাটাগরি তৈরি হবে")}</>}
                {csvPending.newWallets > 0 && <>, {formatNumber(csvPending.newWallets)}{tr("টি নতুন ওয়ালেট তৈরি হবে")}</>}।
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{tr("CSV-তে পরিশোধের আলাদা তারিখ বা বাকির শেষ তারিখ থাকে না; পরিশোধিত অংশ লেনদেনের তারিখেই ধরা হবে।")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" icon="plus" disabled={csvPending.added === 0} onClick={() => { const r = app.importCsv(csvPending.rows); app.toast(r.ok ? tr("{0}টি লেনদেন খাতায় উঠেছে", formatNumber(r.added ?? 0)) : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setCsvPending(null); }}>{tr("খাতায় যোগ করুন")}</Button>
                <Button size="sm" variant="outline" onClick={() => setCsvPending(null)}>{tr("থাক")}</Button>
              </div>
            </div>
          )}
        </Card>
      </div>

      {overpaid.length > 0 && (
        <div role="status" className="mt-4 flex items-start gap-3 rounded-[16px] bg-goldsoft p-4 text-goldink">
          <Icon name="alert" size={20} className="mt-0.5 shrink-0" />
          <p className="num text-[14px] leading-relaxed">
            {formatNumber(overpaid.length)}{tr("টি লেনদেনে মূল পরিমাণের বেশি পরিশোধ লেখা আছে (সম্ভবত দুটি ব্যাকআপ মেলানোর সময় একই বাকি দুবার শোধ ধরা হয়েছে)। ওয়ালেটের ব্যালান্স প্রকৃত টাকা অনুযায়ীই আছে; “")}{overpaid[0].title}{tr("” সহ এগুলো বাকির খাতায় দেখে বাড়তি পরিশোধ বাতিল করুন।")}
          </p>
        </div>
      )}

      <div id="safety" className="scroll-mt-20">
        <SectionTitle icon="shield">{tr("নিরাপত্তা কপি")}</SectionTitle>
        <Card className={cx("divide-y divide-line/70", ring("safety"))}>
          <p className="px-4 py-3 text-[13.5px] leading-relaxed text-muted">{tr("ভুল হয়ে গেলে ফেরার পথ। এগুলোও এই ডিভাইসেই থাকে — ব্যাকআপ ফাইলের বিকল্প নয়।")}</p>
          {daily.map((c) => (
            <div key={c.key} className="flex flex-wrap items-center gap-2.5 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold">{tr("দিনের শেষ অবস্থা")}</p>
                <p className="num text-[12.5px] text-muted">{when(c.at)}</p>
              </div>
              <Button size="sm" variant="soft" icon="download" aria-label={tr("{0}-এর কপি নামান", when(c.at))} onClick={() => downloadText(`hishab-copy-${c.key.slice(4)}.json`, "application/json", c.raw)}>{tr("নামান")}</Button>
              <Button size="sm" variant="outline" onClick={() => restoreRaw(c.raw, tr("এই দিনের খাতা ফিরিয়ে আনবেন?"))}>{tr("ফিরিয়ে আনুন")}</Button>
            </div>
          ))}
          {snaps.map((s) => (
            <div key={s.at} className="flex flex-wrap items-center gap-2.5 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold">{s.reason}</p>
                <p className="num text-[12.5px] text-muted">{when(s.at)}</p>
              </div>
              <Button size="sm" variant="soft" icon="download" aria-label={tr("{0} — কপি নামান", s.reason)} onClick={() => downloadText(`hishab-safety-${new Date(s.at).toISOString().slice(0, 10)}.json`, "application/json", s.raw)}>{tr("নামান")}</Button>
              <Button size="sm" variant="outline" onClick={() => restoreRaw(s.raw, tr("এই নিরাপত্তা কপি ফিরিয়ে আনবেন?"))}>{tr("ফিরিয়ে আনুন")}</Button>
              <Button size="sm" variant="ghost" aria-label={tr("{0} — কপি মুছুন", s.reason)} onClick={() => { removeSnapshot(s.at); setSnapTick((t) => t + 1); }}>{tr("মুছুন")}</Button>
            </div>
          ))}
          {daily.length + snaps.length === 0 && <p className="px-4 py-4 text-[14px] text-muted">{tr("এখনো কোনো কপি জমেনি। খাতায় লেখা শুরু হলে প্রতিদিনের শেষ অবস্থা নিজে থেকেই রাখা হবে।")}</p>}
        </Card>
        <p className="mt-2 px-1 text-[12.5px] leading-relaxed text-muted">{tr("যেদিন খাতা বদলায় সেদিনের একটি কপি থাকে (শেষ ৭ দিন)। ফাইল থেকে আনা, বদলে দেওয়া বা সব মোছার আগেও একটি করে কপি রাখা হয় (শেষ ৩টি)।")}</p>
      </div>

      <SectionTitle icon="sun">{tr("চেহারা")}</SectionTitle>
      <Card className="space-y-5 p-4">
        <Field label={tr("থিম")} hint={tb("“সময়” বেছে নিলে পুরো অ্যাপের রং দিনের সময় ও আবহাওয়ার সঙ্গে বদলায়। হোমের দৃশ্য সব থিমেই আসল সময় দেখায়।", "With “Time” the whole app's colours follow the hour and the weather. The home scene shows the real hour in every theme.")}>
          <Segmented
            value={settings.theme} onChange={(v) => app.setSettings({ theme: v })}
            options={[{ value: "time", label: tb("সময়", "Time") }, { value: "light", label: tb("হালকা", "Light") }, { value: "dark", label: tb("গাঢ়", "Dark") }, { value: "system", label: tb("অটো", "Auto") }]}
          />
        </Field>
        <Field label={tr("সংখ্যার ধরন")}>
          <Segmented value={settings.digits} onChange={(v) => app.setSettings({ digits: v })} options={[{ value: "bn", label: tr("বাংলা ১২৩") }, { value: "en", label: "English 123" }]} />
        </Field>
      </Card>

      {install !== "installed" && (
        <div id="install" className="scroll-mt-20">
          <SectionTitle icon="smartphone">{tr("হোম স্ক্রিনে রাখুন")}</SectionTitle>
          <Card className={cx("flex items-start gap-3 p-4", ring("install"))}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-primarysoft text-primary"><Icon name="smartphone" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-semibold">{tr("অ্যাপের মতো ব্যবহার করুন")}</p>
              {install === "promptable" ? (
                <>
                  <p className="text-[13.5px] leading-relaxed text-muted">{tr("ইনস্টল করলে আলাদা আইকনে, পুরো স্ক্রিনে আর নেট ছাড়াই খুলবে; ব্রাউজারও খাতাকে স্থায়ী জায়গা দেবে।")}</p>
                  <Button size="sm" className="mt-3" icon="download" onClick={() => promptInstall()}>{tr("ইনস্টল করুন")}</Button>
                </>
              ) : install === "ios" ? (
                <p className="text-[13.5px] leading-relaxed text-muted">{tr("Safari-তে শেয়ার (⬆) বোতাম চেপে “Add to Home Screen” বেছে নিন।")}</p>
              ) : (
                <p className="text-[13.5px] leading-relaxed text-muted">{tr("ব্রাউজারের মেনু (⋮) থেকে “Install app” বা “Add to Home screen” বেছে নিন। এই ব্রাউজারে বিকল্পটি না থাকলে Chrome বা Edge-এ খুলে দেখুন।")}</p>
              )}
            </div>
          </Card>
        </div>
      )}

      <SectionTitle icon="book">{tr("খাতার নিয়ম")}</SectionTitle>
      <Card className="divide-y divide-line/70">
        {[
          ["shield", tr("কোনো বিজ্ঞাপন, ট্র্যাকার, অ্যানালিটিক্স বা বাইরের স্ক্রিপ্ট নেই। অ্যাপ বাইরের কোনো ঠিকানায় যোগাযোগই করে না।")],
          ["banknote", tr("টাকা পয়সায় (পূর্ণসংখ্যা) রাখা হয়, তাই হিসাবে দশমিকের গোলমাল হয় না।")],
          ["receipt", tr("মাসের খরচে বাকি ধরা হয়; ওয়ালেট কমে শুধু প্রকৃত পরিশোধে। স্থানান্তর আয়-খরচ নয়।")],
          ["pen", tr("মুনশি ছোট একটি অফলাইন মডেল; খাতা বদলায় এমন কাজ আগে খসড়া দেখায় — আপনি নিশ্চিত না করলে কিছুই ওঠে না।")],
        ].map(([i, t]) => (
          <div key={t} className="flex items-start gap-3 px-4 py-3.5"><Icon name={i} size={19} className="mt-0.5 shrink-0 text-primary" /><p className="text-[14.5px] leading-relaxed">{t}</p></div>
        ))}
      </Card>

      <SectionTitle icon="alert">{tr("বিপজ্জনক এলাকা")}</SectionTitle>
      <Card className="border-rose/40 p-4">
        <p className="text-[15px] font-semibold">{tr("সব ডেটা মুছে নতুন করে শুরু")}</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{tr("সব লেনদেন, ওয়ালেট, বাজেট মুছে শুরুর ওয়ালেট-ক্যাটাগরি ফিরবে। আগে একটি ব্যাকআপ ফাইল নামিয়ে নিন।")}</p>
        <Button variant="danger" size="sm" icon="trash" className="mt-3" onClick={() => app.askConfirm({ title: tr("সব ডেটা মুছবেন?"), body: tr("খাতা সম্পূর্ণ খালি হবে। একটি নিরাপত্তা কপি এই ডিভাইসে থাকবে, তবে ব্যাকআপ ফাইল না থাকলে সেটাই শেষ ভরসা।"), typeToConfirm: tr("রিসেট"), confirmLabel: tr("সব মুছুন"), danger: true, onConfirm: () => { app.resetAll(); app.toast(tr("খাতা নতুন করে শুরু হয়েছে")); } })}>{tr("রিসেট")}</Button>
      </Card>

      <p className="mt-9 text-center text-[12.5px] leading-relaxed text-muted">
        {tb("হিসাব ৩.২ · আপনার টাকা, আপনার হিসাব, আপনার যন্ত্রে", "Hishab 3.2 · your money, your books, your device")}<br />
        {tb("হরফ: Hind Siliguri, Tiro Bangla, Noto Serif Bengali, Cormorant Garamond (SIL OFL), Hadi Rounded ও FN Kothakoli · আইকন: Lucide (ISC)", "Type: Hind Siliguri, Tiro Bangla, Noto Serif Bengali, Cormorant Garamond (SIL OFL), Hadi Rounded and FN Kothakoli · Icons: Lucide (ISC)")}
      </p>
    </div>
  );
}
