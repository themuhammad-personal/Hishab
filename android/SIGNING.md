# স্থায়ী Android Signing

ডিবাগ APK উন্নয়নের জন্য। এটি production signing বা প্রতিটি CI run-এর APK পরস্পর update করতে পারার নিশ্চয়তা নয়। স্থায়ী key কেবল আপনার নিয়ন্ত্রিত নিরাপদ মেশিনে তৈরি করুন। এই রিপোতে কোনো key বা password যোগ করবেন না।

## ১. নিজের মেশিনে key বানান

JDK ইনস্টল করে রিপোজিটরির বাইরের নিরাপদ ফোল্ডারে চালান। Password কমান্ডে লিখবেন না; prompt-এ দিন।

```sh
keytool -genkeypair -v -keystore hishab-release.jks -alias hishab -keyalg RSA -keysize 3072 -validity 10000
```

ফাইল ও password-এর আলাদা encrypted offline কপি রাখুন। Key হারালে একই application ID-তে আগের ইনস্টলের ওপর update দেওয়া যাবে না।

## ২. চারটি GitHub Secret যোগ করুন

GitHub repository → Settings → Secrets and variables → Actions → New repository secret:

| Secret | মান |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `.jks` ফাইলের Base64, এটি encryption নয় |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | উপরের উদাহরণে `hishab` |
| `ANDROID_KEY_PASSWORD` | key password, keystore-এর সঙ্গে একই হলে সেই একই মান |

Linux: `base64 -w 0 hishab-release.jks`; macOS: `base64 < hishab-release.jks | tr -d '\n'`; Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes('hishab-release.jks'))`। আউটপুট সরাসরি Secret-এ দিন, issue/log/chat বা source file-এ নয়।

## ৩. Signed APK তৈরি করুন

Actions → Android Native → Run workflow → branch `android-native` → `release` নির্বাচন → Run। সব পরীক্ষা পাস হলে `hishab-native-signed-release-*` artifact থেকে APK নিন। একই চারটি Secret সব পরবর্তী release-এ রাখুন। প্রথমবার debug APK-এর application ID একই হলে আগে JSON backup নিন; debug থেকে release-এ signature বদলানোর জন্য uninstall লাগতে পারে।

Workflow key-টি checkout-এর বাইরে runner temp-এ decode করে; release build-এ environment দিয়ে নেয়; শেষে মুছে দেয়। Secrets না থাকলে release step ব্যর্থ হবে, কখনো debug key দিয়ে production release বানাবে না।

## ৪. যাচাই

```sh
apksigner verify --verbose --print-certs app-release.apk
aapt dump permissions app-release.apk
```

দ্বিতীয় আউটপুটে `android.permission.INTERNET` থাকা চলবে না। ফাইলে key/password নেই কি না `git status` ও staged diff দেখে নিন। সরবরাহ করা PAT কাজ শেষে revoke করুন এবং ভবিষ্যতে সীমিত-মেয়াদের fine-grained token ব্যবহার করুন।