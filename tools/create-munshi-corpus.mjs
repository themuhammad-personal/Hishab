import fs from 'node:fs';
const cases = [];
const bn = n => String(n).replace(/\d/g, c => '০১২৩৪৫৬৭৮৯'[+c]);
const add = (text, expected, language, category) => cases.push({ id: `munshi-${String(cases.length + 1).padStart(3, '0')}`, text, expected, language, category });
const items = ['বাজার', 'চাল', 'ডাল', 'সবজি', 'মাছ', 'ডিম', 'রিকশা ভাড়া', 'বাস ভাড়া', 'ওষুধ', 'বই'];
const templates = [(item, n) => `আজ ${item} ${bn(n)} টাকা খরচ`, (item, n) => `${item} কিনলাম ${n} টাকা`, (item, n) => `গতকাল ${item} ${bn(n)} টাকার খরচ`, (item, n) => `${item} বাবদ ৳${n} দিলাম`, (item, n) => `${item} ${bn(n)} টাকা দিয়েছি`];
items.forEach((item, i) => templates.forEach((template, j) => { const n = 20 + i * 137 + j * 53; add(template(item, n), { type: 'add', kind: 'expense', amount: n * 100 }, 'bn', 'expense'); }));
const latinItems = ['bazar', 'chal', 'dal', 'sobji', 'mach', 'dim', 'rickshaw bhara', 'bus vara', 'osud', 'boi'];
const latinTemplates = [(item, n) => `ajke ${item} ${n} taka khoroch`, (item, n) => `${item} ${n} tk dilam`, (item, n) => `gotokal ${item} ${n} taka kinechi`, (item, n) => `${item} ${n} taka khoroch korlam`, (item, n) => `${item} babod ${n} taka diyechi`];
latinItems.forEach((item, i) => latinTemplates.forEach((template, j) => { const n = 35 + i * 67 + j * 31; add(template(item, n), { type: 'add', kind: 'expense', amount: n * 100 }, 'banglish', 'expense'); }));
const typoItems = ['রিক্সা ভাড়া', 'রিশকা ভাড়া', 'ওসুধ', 'অষুধ', 'বিদ্দুত বিল', 'riksa bhara', 'riksaw vara', 'caal'];
typoItems.forEach((item, i) => [45, 80, 125, 350, 785].forEach((n, j) => add(`${j % 2 ? 'ajke' : 'আজ'} ${item} ${j % 2 ? n : bn(n)} ${j % 2 ? 'taka khoroc' : 'টাকা খরচ'}`, { type: 'add', kind: 'expense', amount: n * 100 }, 'typo', 'expense')));
const incomeTemplates = [n => `বেতন পেলাম ${bn(n)} টাকা`, n => `${bn(n)} টাকা বেতন পেয়েছি`, n => `আজ বেতন ${n} টাকা পেলাম`, n => `salary received ${n} taka`, n => `beton pelam ${n} taka`, n => `মাইনে পেলাম ${bn(n)} টাকা`];
incomeTemplates.forEach((template, i) => [15000, 18050, 25000, 35000, 50000].forEach(n => add(template(n), { type: 'add', kind: 'income', amount: n * 100 }, i >= 3 && i <= 4 ? 'banglish' : 'bn', 'income')));
['রহিম', 'করিম', 'সুমন', 'রুবেল', 'হাসান'].forEach((party, i) => {
  add(`${party}কে ${bn(500 + i * 100)} টাকা ধার দিলাম`, { type: 'add', kind: 'income', amount: (500 + i * 100) * 100, paidAmount: 0 }, 'bn', 'receivable');
  add(`${party} থেকে ${bn(1000 + i * 100)} টাকা ধার নিলাম`, { type: 'add', kind: 'expense', amount: (1000 + i * 100) * 100, paidAmount: 0 }, 'bn', 'payable');
  add(`${party} স্টোরে ${bn(750 + i * 100)} টাকা বাকি`, { type: 'add', kind: 'expense', amount: (750 + i * 100) * 100, paidAmount: 0 }, 'bn', 'payable');
});
[
  'আজ বাজারে ৫০০ টাকা খরচ করিনি', 'চাল ৫০০ টাকা কিনিনি', 'বেতন ৩৫০০০ টাকা পাইনি', 'রিকশা ভাড়া ৬০ টাকা দিইনি',
  'বাজার ২০০ টাকা লিখো না', 'আমার বেতন ২৫০০০ টাকা পেলাম না', '৫০০ টাকা দিয়েছি না', 'ওষুধ ৮০ টাকা কিনিনি',
  'বাজার ৫০০ টাকা দিলাম না', 'চাল ১০০ টাকা খরচ না', 'bazar 500 taka khoroch korini', 'salary 35000 taka paini',
  'rickshaw 60 taka deini', 'chal 100 taka kinini', 'bazar 500 taka dilam na', "don't add 500 taka expense", "didn't spend 500 taka", 'do not add 500 taka',
  'বিকাশে ৫০০ টাকা দেইনি', 'আজ বাজার ১৫০০ টাকা দেইনাই',
].forEach(text => add(text, { type: null }, /[a-z]/i.test(text) ? 'banglish' : 'bn', 'negation'));
['১০ ডলার খরচ', 'বেতন ৫০০ USD পেলাম', 'চাল ২০ রুপি', 'বাজার ১০০ INR', '৫০ ইউরো খরচ', '10 EUR spent', 'salary 100 GBP', '৫০ রিয়াল দিলাম', '২০ দিরহাম খরচ', 'grocery $15', 'বাজার €10', '£30 income', '₹500 expense', '50 AED khoroch', '20 SAR paid'].forEach(text => add(text, { type: null }, /[a-z]/i.test(text) ? 'banglish' : 'bn', 'foreign-currency'));
[['বাজারে আড়াইশ টাকা খরচ', 25000], ['রিকশায় দেড়শ টাকা দিলাম', 15000], ['বাজারে আড়াইশো টাকা খরচ', 25000], ['চাল দেড় হাজার টাকা', 150000], ['চাল আড়াই হাজার টাকা', 250000], ['বাজারে সাড়ে তিন হাজার টাকা', 350000], ['বাজারে পাঁচশো টাকা', 50000], ['বাজারে একশো বিশ টাকা', 12000], ['চাল ১.১৫ হাজার টাকা', 115000], ['চাল 1.005 টাকা খরচ', null]].forEach(([text, amount]) => add(text, amount == null ? { type: null } : { type: 'add', kind: 'expense', amount }, 'bn', 'number-words'));
[['report dekhao', 'navigate'], ['baki khata kholo', 'navigate'], ['রিপোর্ট দেখাও', 'navigate'], ['ওয়ালেট খোলো', 'navigate'], ['home dekhao', 'navigate'], ['shopping list dekhao', 'navigate'], ['ডার্ক মোড চালু করো', 'settings'], ['dark mode chalu koro', 'settings'], ['english digit koro', 'settings'], ['বাংলা সংখ্যা করো', 'settings'], ['backup download koro', 'action'], ['ব্যাকআপ ডাউনলোড করো', 'action'], ['ajke koto khoroch holo', null], ['e mashe koto bachlo', null], ['এই মাসে কত খরচ হলো', null], ['মোট ব্যালান্স কত', null], ['তোমার সীমাবদ্ধতা কী', null], ['তুমি কে', null], ['চাল খুঁজে দাও', 'navigate'], ['গত মাসের রিপোর্ট দেখাও', 'action']].forEach(([text, type]) => add(text, { type }, /[a-z]/i.test(text) ? 'banglish' : 'bn', 'agent'));
fs.mkdirSync('android/core/src/test/resources', { recursive: true });
fs.writeFileSync('android/core/src/test/resources/munshi-corpus.json', JSON.stringify({ description: 'Curated regression corpus, not a blind general-language benchmark. Generated item/amount variations and hand-authored safety/agent cases are both explicitly labelled.', cases }, null, 2) + '\n');
console.log(`${cases.length} unique labelled Bangla, Banglish and misspelling utterances.`);