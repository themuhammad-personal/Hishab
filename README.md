# হিসাব · Hishab

বাংলা-প্রথম, **সম্পূর্ণ অফলাইন** ব্যক্তিগত হিসাবের খাতা (PWA)। আয়-খরচ, বাকির খাতা, ওয়ালেট, কেনার তালিকা, বাজেট, রিপোর্ট, অফলাইন সহকারী “মুনশি” এবং JSON/CSV ফাইল ব্যাকআপ।

- **কোনো সার্ভার নেই।** ডেটাবেস, API, অ্যাকাউন্ট, environment variable — কিছুই লাগে না। `dist/` ফোল্ডারটি যেকোনো static hosting-এ (বা সাবফোল্ডারে) তুলে দিলেই চলে।
- **সব ডেটা শুধু ডিভাইসে।** লাইভ খাতা `localStorage`-এ, দ্বিতীয় কপি ও দৈনিক কপি IndexedDB-তে। অ্যাপ বাইরের কোনো ঠিকানায় যোগাযোগ করে না (CSP: `connect-src 'self'`)।
- **ডেটা সরানোর একমাত্র পথ ফাইল:** পূর্ণ ব্যাকআপ (JSON) ও লেনদেনের তালিকা (CSV) — নামানো ও ফেরানো দুটোই।
- নকশা: টাকার নোট, কয়েন ও বাজার-ঘাটের নিজস্ব পরিচয়; প্রতি পেজে আলাদা আঁকা দৃশ্য, ১৫০+ ক্যাটাগরি আইকন, নামের কয়েন-অ্যানিমেশন। বিস্তারিত: [`docs/DESIGN.md`](docs/DESIGN.md)
- অডিট, অগ্রাধিকার ও যাচাই: [`docs/AUDIT.md`](docs/AUDIT.md)

## চালানো

```bash
npm install
npm run build      # tsc + vite → dist/ (sw.js ও files.json সহ)
npm run preview    # dist/ স্থানীয়ভাবে দেখা
```

## যাচাই

```bash
npm test           # ১৩৭টি টেস্ট: টাকা, হিসাব, ব্যাকআপ/CSV round-trip, মুনশি, শেল
npm run lint       # ০ error
npm run typecheck
```

## কাঠামো

| পথ | কাজ |
|---|---|
| `src/lib/store.tsx` | অবস্থা, `localStorage`, IndexedDB-তে দ্বিতীয় কপি, undo, ফাইল এক্সপোর্ট/ইমপোর্ট |
| `src/lib/vault.ts` | IndexedDB: সর্বশেষ অবস্থা + শেষ ৭ দিনের দৈনিক কপি |
| `src/lib/backup.ts` | যাচাই, import, merge (tombstone, last-writer-wins), ব্যাকআপের বয়স |
| `src/lib/csv.ts` | CSV এক্সপোর্ট ও ইমপোর্ট (ডুপ্লিকেট বাদ), `.ics` রিমাইন্ডার |
| `src/lib/money.ts` · `accounting.ts` | poisha পূর্ণসংখ্যা; ব্যালান্স, বাকি, বাজেট |
| `src/lib/assistant.ts` · `agent.ts` · `dialogue.ts` | মুনশি: intent মডেল + নিখুঁত slot পার্সিং, UI-র সব কাজ, এক ধাপের কথোপকথন-স্মৃতি |
| `src/lib/intent-model.*` | ফোনেই চলা ছোট intent মডেল (char n-gram); প্যানেল খোলার সময় লোড হয় |
| `src/offline-worker.js` | বিল্ডের সব ফাইল ক্যাশ (content hash); নতুন সংস্করণে পুরোনো ক্যাশ মোছে |
| `src/components/Shell.tsx` | মাস্টহেড, বাম সাইডবার, ডক |
| `src/components/Munshi*.tsx` | সহকারীর মুখ, প্যানেল, ভাউচার |

## পুরোনো সংস্করণ থেকে

স্টোরেজ কী অপরিবর্তিত (`hishab:ledger:v1`, `hishab:settings` …), স্কিমা ১-ই আছে — পুরোনো ইনস্টল একই ঠিকানায় খুললে ডেটা হুবহু থাকে। সিঙ্কের ফেলে যাওয়া কী (`hishab:ledger-id`, `hishab:server-version`) প্রথম বুটে মুছে যায়। পুরোনো লিংক (`/dues`, `/transactions?new=1`) নিজে থেকে hash route-এ বদলে যায়।

<!-- Hishab 3.2 -->
