"use client";

import { useRef, useState } from "react";
import { PageHeader } from "@/components/Common";
import { Icon } from "@/components/Icon";
import { Button, Card, Field, SectionTitle, Segmented, TextInput } from "@/components/ui";
import { ledgerCounts, makeBackup, parseBackup } from "@/lib/backup";
import { downloadText, transactionsCsv } from "@/lib/csv";
import { formatNumber } from "@/lib/money";
import { useApp } from "@/lib/store";
import type { Ledger } from "@/lib/types";

export default function SettingsPage() {
  const app = useApp();
  const { settings, ledger, derived } = app;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ ledger: Ledger; name: string } | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setImportErrors([]);
    setPending(null);
    if (f.size > 20_000_000) return setImportErrors(["ফাইল অতিরিক্ত বড়"]);
    const { ledger: l, errors } = parseBackup(await f.text());
    if (l) setPending({ ledger: l, name: f.name });
    else setImportErrors(errors);
    if (fileRef.current) fileRef.current.value = "";
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(app.ledgerId);
      app.toast("সিঙ্ক কী কপি হয়েছে", { tone: "success" });
    } catch {
      setShowKey(true);
    }
  };

  const counts = ledgerCounts(ledger);

  return (
    <div>
      <PageHeader title="সেটিংস" />

      <SectionTitle>চেহারা</SectionTitle>
      <Card className="space-y-5 p-4">
        <Field label="থিম">
          <Segmented value={settings.theme} onChange={(v) => app.setSettings({ theme: v })} options={[{ value: "light", label: "দিন" }, { value: "dark", label: "রাত" }, { value: "system", label: "ফোনের মতো" }]} />
        </Field>
        <Field label="সংখ্যার ধরন">
          <Segmented value={settings.digits} onChange={(v) => app.setSettings({ digits: v })} options={[{ value: "bn", label: "বাংলা ১২৩" }, { value: "en", label: "English 123" }]} />
        </Field>
      </Card>

      <SectionTitle>ডেটা ও সিঙ্ক</SectionTitle>
      <Card className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primarysoft text-primary"><Icon name="cloud" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[16.5px] font-bold">ডিভাইসে সংরক্ষিত, সার্ভারে ব্যাকআপ</p>
            <p className="text-[13.5px] leading-relaxed text-muted">সব এন্ট্রি আগে এই ডিভাইসে সেভ হয়; ইন্টারনেট থাকলে আপনার সিঙ্ক কী দিয়ে সার্ভারে কপি রাখা হয়। নেট না থাকলেও অ্যাপ পুরো চলে।</p>
          </div>
        </div>
        <div className="rounded-2xl bg-surface2 p-3.5">
          <p className="text-[12.5px] font-semibold text-muted">আপনার সিঙ্ক কী (পাসওয়ার্ডের মতো গোপন রাখুন)</p>
          <p className="num mt-1 break-all font-mono text-[13.5px]">{showKey ? app.ledgerId : "••••••••-••••-••••-••••-••••••••" + app.ledgerId.slice(-4)}</p>
          <div className="mt-2.5 flex gap-2">
            <Button size="sm" variant="soft" icon="key" onClick={() => setShowKey((v) => !v)}>{showKey ? "লুকান" : "দেখান"}</Button>
            <Button size="sm" variant="soft" icon="copy" onClick={copyKey}>কপি</Button>
            <Button size="sm" variant="soft" icon="refresh" onClick={app.syncNow}>এখনই সিঙ্ক</Button>
          </div>
        </div>
        <details className="group rounded-2xl border border-line px-3.5">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-semibold">অন্য ডিভাইসের খাতা যুক্ত করুন <Icon name="chevron-down" size={18} className="transition group-open:rotate-180" /></summary>
          <div className="space-y-3 pb-4">
            <p className="text-[13px] text-muted">অন্য ডিভাইসের সিঙ্ক কী এখানে দিলে এই ডিভাইসের বর্তমান ডেটা সেই খাতা দিয়ে বদলে যাবে।</p>
            <TextInput value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" className="font-mono text-[14px]" />
            <Button
              variant="outline" size="sm" disabled={keyInput.trim().length < 32}
              onClick={() => app.askConfirm({
                title: "এই ডিভাইসের ডেটা বদলে ফেলবেন?", body: "বর্তমান ডেটা মুছে সেই কী-র খাতা বসবে। আগে ব্যাকআপ ফাইল নামিয়ে নিলে নিরাপদ।", confirmLabel: "যুক্ত করুন", danger: true,
                onConfirm: async () => { const r = await app.connectLedger(keyInput); app.toast(r.ok ? "খাতা যুক্ত হয়েছে" : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setKeyInput(""); },
              })}
            >যুক্ত করুন</Button>
          </div>
        </details>
      </Card>

      <SectionTitle>ব্যাকআপ ও এক্সপোর্ট</SectionTitle>
      <Card className="space-y-3 p-4">
        <p className="text-[13.5px] text-muted">
          এখন খাতায় {formatNumber(counts.transactions)}টি লেনদেন, {formatNumber(counts.wallets)}টি ওয়ালেট, {formatNumber(counts.categories)}টি ক্যাটাগরি।
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Button variant="soft" icon="download" onClick={() => downloadText(`hishab-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json", JSON.stringify(makeBackup(ledger), null, 2))}>পূর্ণ ব্যাকআপ (JSON)</Button>
          <Button variant="soft" icon="download" onClick={() => downloadText("hishab-all.csv", "text/csv", transactionsCsv(ledger, derived))}>সব লেনদেন (CSV)</Button>
          <Button variant="outline" icon="upload" className="sm:col-span-2" onClick={() => fileRef.current?.click()}>ব্যাকআপ থেকে রিস্টোর</Button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label="ব্যাকআপ ফাইল বেছে নিন" />

        {importErrors.length > 0 && (
          <div role="alert" className="rounded-2xl bg-rosesoft p-4 text-rose">
            <p className="font-bold">ফাইলটি রিস্টোর করা যাবে না</p>
            <ul className="mt-1 list-disc pl-5 text-[13.5px]">{importErrors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        {pending && (() => {
          const c = ledgerCounts(pending.ledger);
          return (
            <div className="anim-rise rounded-2xl border border-primary/40 bg-primarysoft p-4">
              <p className="text-[15.5px] font-bold text-primary">প্রিভিউ — “{pending.name}”</p>
              <p className="mt-1 text-[14px]">{formatNumber(c.transactions)}টি লেনদেন · {formatNumber(c.wallets)}টি ওয়ালেট · {formatNumber(c.categories)}টি ক্যাটাগরি · {formatNumber(c.payments)}টি পরিশোধ। ফাইলটি পুরোপুরি যাচাই হয়েছে।</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" icon="plus" onClick={() => { const r = app.mergeLedger(pending.ledger); app.toast(r.ok ? "ব্যাকআপ একত্র করা হয়েছে" : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); }}>বর্তমানের সাথে একত্র করুন</Button>
                <Button size="sm" variant="danger" icon="refresh" onClick={() => app.askConfirm({ title: "পুরো খাতা প্রতিস্থাপন করবেন?", body: "বর্তমান সব ডেটা ফাইলের ডেটা দিয়ে বদলে যাবে।", confirmLabel: "প্রতিস্থাপন", danger: true, onConfirm: () => { const r = app.replaceLedger(pending.ledger); app.toast(r.ok ? "রিস্টোর সম্পন্ন" : r.error, { tone: r.ok ? "success" : "error" }); if (r.ok) setPending(null); } })}>প্রতিস্থাপন</Button>
                <Button size="sm" variant="outline" onClick={() => setPending(null)}>বাতিল</Button>
              </div>
            </div>
          );
        })()}
      </Card>

      <SectionTitle>গোপনীয়তা ও নিয়ম</SectionTitle>
      <Card className="divide-y divide-line">
        {[
          ["shield", "কোনো বিজ্ঞাপন, ট্র্যাকার বা অ্যানালিটিক্স নেই।"],
          ["banknote", "টাকা পয়সায় (পূর্ণসংখ্যা) রাখা হয়, তাই হিসাবে দশমিকের গোলমাল হয় না।"],
          ["receipt", "মাসের খরচে বাকি ধরা হয়; ওয়ালেট কমে শুধু প্রকৃত পরিশোধে। স্থানান্তর আয়-খরচ নয়।"],
          ["sparkle", "সহকারী শুধু খসড়া দেয়; আপনি নিশ্চিত না করলে কিছুই বদলায় না।"],
        ].map(([i, t]) => (
          <div key={t} className="flex items-start gap-3 px-4 py-3.5"><Icon name={i} size={19} className="mt-0.5 shrink-0 text-primary" /><p className="text-[14.5px] leading-relaxed">{t}</p></div>
        ))}
      </Card>

      <SectionTitle>বিপজ্জনক এলাকা</SectionTitle>
      <Card className="border-rose/40 p-4">
        <p className="text-[15px] font-bold">সব ডেটা মুছে নতুন করে শুরু</p>
        <p className="mt-1 text-[13.5px] text-muted">সব লেনদেন, ওয়ালেট, বাজেট মুছে ডিফল্ট ওয়ালেট-ক্যাটাগরি ফিরবে। আগে ব্যাকআপ নিয়ে নিন।</p>
        <Button variant="danger" size="sm" icon="trash" className="mt-3" onClick={() => app.askConfirm({ title: "সব ডেটা মুছবেন?", body: "এটি ফেরানো যাবে না (ব্যাকআপ না থাকলে)।", typeToConfirm: "রিসেট", confirmLabel: "সব মুছুন", danger: true, onConfirm: () => { app.resetAll(); app.toast("খাতা নতুন করে শুরু হয়েছে"); } })}>রিসেট</Button>
      </Card>

      <p className="mt-8 text-center text-[12.5px] text-muted">হিসাব · আপনার খাতা, আপনার নিয়ন্ত্রণে<br />ফন্ট: Hind Siliguri (SIL OFL)</p>
    </div>
  );
}
