# হিসাব · Hishab

বাংলা-প্রথম, offline-first ব্যক্তিগত হিসাবের অ্যাপ (PWA) — Next.js + PostgreSQL (Drizzle)।
আয়-খরচ, বাকির খাতা, ওয়ালেট, কেনার তালিকা, বাজেট, রিপোর্ট, অফলাইন সহকারী, JSON/CSV ব্যাকআপ।

- অডিট ও সিদ্ধান্ত: [`docs/AUDIT.md`](docs/AUDIT.md)
- ডেটা আগে ডিভাইসে (localStorage), পরে `/api/ledger/[id]`-এর মাধ্যমে Postgres-এ ব্যাকআপ।
- ফন্ট: Hind Siliguri (SIL OFL)।

```bash
npm run build && npm start
```
