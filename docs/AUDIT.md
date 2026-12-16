# হিসাব — অডিট ও উন্নয়ন নোট

## পরিস্থিতি
মূল রিপোজিটরি (`arena/f2b8d2b5-hishab`) একটি Kotlin + Jetpack Compose Android অ্যাপ। এই sandbox-এ JDK/Android SDK নেই, তাই সেটি কম্পাইল করা যায় না।
এই প্রজেক্টে একই হিসাব-নীতিতে একটি PWA (Next.js + PostgreSQL) তৈরি হয়েছে, যা ফোনে "Add to Home screen" করলে নেটিভ অ্যাপের মতো চলে।

## মূল অ্যাপে পাওয়া সমস্যা (কোড পড়ে যাচাইকৃত)
| # | জায়গা | সমস্যা |
|---|---|---|
| 1 | `LocalAssistant.kt:73` | `lower.contains("বাদ")` — "বাদাম ৫০ টাকা" লিখলে মুছে ফেলার খসড়া হয়ে যায়। |
| 2 | `LocalAssistant.kt:125` | `contains("পাব")` — "পাবনা"/"পাবলিক" লিখলে লেনদেন বাকি ধরা হয়। |
| 3 | `LocalAssistant.kt:72,119` | `contains("pay")`, `contains("আয়")` — substring মিল, ভুল intent। |
| 4 | নেই | সহকারীতে ওয়ালেট না বললে সবসময় প্রশ্ন করে; একটিমাত্র বিকল্প থাকলে আগে থেকে বেছে নেওয়া উচিত। |
| 5 | নেই | বাজেটে ৮০%/১০০% সতর্কতা খরচ সংরক্ষণের মুহূর্তে দেখানো হয় না। |

`docs/android/LocalAssistant-wordmatch.patch` — (১)–(৩)-এর জন্য whole-word matching প্যাচ। **কম্পাইল করে যাচাই করা হয়নি**; `./gradlew testDebugUnitTest` চালিয়ে নিন।

## ওয়েব অ্যাপে যা করা হয়েছে
- সব টাকা পূর্ণসংখ্যা poisha; ইনপুট parse-এ binary float নেই।
- মাসের খরচ বাকিসহ; ওয়ালেট কমে শুধু প্রকৃত পরিশোধে; স্থানান্তর আয়-খরচ নয়।
- বাকির খাতা: আংশিক পরিশোধ, ইতিহাস, বাতিল (undo), before→after প্রিভিউ, .ics রিমাইন্ডার।
- সহকারী: whole-word parser, অস্পষ্ট হলে প্রশ্ন, draft একবারই কার্যকর।
- ব্যাকআপ: schema-versioned JSON, কঠোর validation (referential integrity সহ), preview, merge/replace; CSV-তে formula-injection সুরক্ষা।
- অফলাইন-first: localStorage + service worker; ইন্টারনেট থাকলে সিঙ্ক কী দিয়ে Postgres-এ optimistic-concurrency সিঙ্ক, conflict-এ merge।
- Dark mode semantic tokens, ৪৮px+ টাচ টার্গেট, reduced-motion, keyboard shortcut (`N`)।

## জানা সীমাবদ্ধতা
- অ্যাকাউন্ট সিস্টেম নেই; সিঙ্ক কী-ই গোপন চাবি। কী হারালে সার্ভারের কপি পুনরুদ্ধার করা যাবে না (JSON ব্যাকআপ নিন)।
- দুই ডিভাইসে একই সময়ে "পরিশোধ বাতিল" করলে merge-এ বাতিল পরিশোধ ফিরে আসতে পারে (payments append-only)।
- Push notification নেই; রিমাইন্ডারের জন্য ক্যালেন্ডার (.ics)।
