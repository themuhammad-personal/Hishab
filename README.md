# হিসাব · Hishab

বাংলা-প্রথম, offline-first ব্যক্তিগত হিসাবের অ্যাপ (PWA) — Next.js + PostgreSQL (Drizzle)।
আয়-খরচ, বাকির খাতা, ওয়ালেট, কেনার তালিকা, বাজেট, রিপোর্ট, অফলাইন সহকারী, JSON/CSV ব্যাকআপ।

- অডিট, সিদ্ধান্ত ও ডিজাইন নিয়ম: [`docs/AUDIT.md`](docs/AUDIT.md)
- ডেটা আগে ডিভাইসে (localStorage), পরে `/api/ledger/[id]`-এর মাধ্যমে Postgres-এ ব্যাকআপ/সিঙ্ক।
- সব টাকা পূর্ণসংখ্যা poisha; ফন্ট Hind Siliguri (SIL OFL, self-hosted)।

## চালানো

```bash
cp .env.example .env        # DATABASE_URL নিজের মান দিন (কখনো কমিট করবেন না)
npm install
npx drizzle-kit push        # ledgers টেবিল
npm run build && npm start
```

## টেস্ট

```bash
npm test            # হিসাব, টাকা, ব্যাকআপ/মার্জ, CSV, সহকারী
npm run typecheck
```

## কাঠামো

| পথ | কাজ |
|---|---|
| `src/lib/money.ts` | poisha পার্স/ফরম্যাট (float-মুক্ত) |
| `src/lib/accounting.ts` | ব্যালান্স, বাকি, মাসিক/ক্যাটাগরি যোগফল, বাজেট |
| `src/lib/backup.ts` | যাচাই, import, merge (tombstone, last-writer-wins) |
| `src/lib/store.tsx` | অবস্থা, localStorage, সিঙ্ক, undo |
| `src/lib/safety.ts` | ধ্বংসাত্মক কাজের আগে নিরাপত্তা কপি |
| `src/lib/assistant.ts` | অফলাইন বাংলা সহকারী: সব কাজের খসড়া, অস্পষ্টে প্রশ্ন |
| `src/lib/intent-model.ts` + `intent-model.json` | ফোনেই চলা ছোট্ট intent মডেল (char n-gram, ~২৭৭ KB, বাংলা/Banglish) |
| `public/sw.js` | অফলাইন ক্যাশ ও আপডেট (build-id সহ) |
