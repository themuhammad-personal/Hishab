/**
 * Category icons, grouped the way people think about money, and a keyword map that picks a
 * fitting icon from a category's name ("মাছ" → fish, "রিকশা" → bike). Icons are stored on the
 * category by name, so every name that ever shipped stays valid.
 */
export const ICON_GROUPS: { title: string; icons: string[] }[] = [
  { title: "টাকা-পয়সা", icons: ["banknote", "coins", "wallet", "wallet-cards", "hand-coins", "piggy", "bank", "landmark", "vault", "credit-card", "receipt", "receipt-text", "badge-percent", "percent", "calculator", "scale", "briefcase", "trending-up", "trending-down", "handshake", "gift"] },
  { title: "বাজার ও খাবার", icons: ["basket", "shopping-cart", "shopping-bag", "bag", "store", "package", "utensils", "utensils-crossed", "hand-platter", "wheat", "fish", "beef", "drumstick", "egg", "milk", "carrot", "apple", "banana", "cherry", "salad", "soup", "cooking-pot", "coffee", "cup-soda", "ice-cream-cone", "cake", "candy", "cookie", "pizza", "sandwich", "croissant"] },
  { title: "যাতায়াত", icons: ["bus", "car", "car-taxi-front", "bike", "train-front", "tram-front", "ship", "sailboat", "truck", "plane", "fuel", "map-pin", "luggage"] },
  { title: "ঘর ও বিল", icons: ["home", "key-round", "door-open", "bed", "sofa", "armchair", "lamp", "lightbulb", "bolt", "plug", "fan", "flame", "droplet", "droplets", "shower-head", "washing-machine", "refrigerator", "hammer", "wrench", "paintbrush", "paint-roller", "trash-2"] },
  { title: "ফোন ও যন্ত্র", icons: ["phone", "phone-call", "wifi", "router", "satellite-dish", "tv", "radio", "laptop", "monitor", "printer", "mail", "globe", "newspaper"] },
  { title: "স্বাস্থ্য", icons: ["heart", "heart-pulse", "pill", "stethoscope", "syringe", "hospital", "thermometer", "glasses", "baby", "dumbbell"] },
  { title: "শিক্ষা", icons: ["book", "book-open", "graduation", "school", "backpack", "library", "pencil", "notebook-pen"] },
  { title: "পোশাক ও সাজ", icons: ["shirt", "footprints", "watch", "gem", "scissors", "umbrella"] },
  { title: "বিনোদন ও উৎসব", icons: ["film", "music", "gamepad-2", "ticket", "camera", "palette", "tent", "trophy", "party-popper", "moon-star", "star", "sparkle"] },
  { title: "পরিবার ও অন্যান্য", icons: ["users", "heart-handshake", "hand-heart", "paw", "flower-2", "sprout", "tree-palm", "tractor", "sun", "cloud-rain", "cigarette", "shield", "target", "tag"] },
];

const RULES: [RegExp, string][] = [
  [/মাছ|ইলিশ|শুঁটকি/, "fish"], [/মুরগি|চিকেন/, "drumstick"], [/মাংস|গরুর|খাসি/, "beef"], [/ডিম/, "egg"], [/দুধ|দই/, "milk"],
  [/চাল|ডাল|আটা|গম|ধান/, "wheat"], [/সবজি|শাক|তরকারি|কাঁচা/, "carrot"], [/ফল/, "apple"], [/মিষ্টি|কেক/, "cake"],
  [/চা\b|চা-|কফি|নাস্তা/, "coffee"], [/রান্না|মসলা|তেল-নুন/, "cooking-pot"], [/খাবার|খাওয়া|রেস্টুরেন্ট|হোটেল/, "utensils"],
  [/বাজার|সদাই|মুদি/, "basket"], [/কেনাকাটা|শপিং/, "shopping-bag"],
  [/রিকশা|সাইকেল|বাইক/, "bike"], [/সিএনজি|ট্যাক্সি|উবার|পাঠাও|গাড়ি/, "car-taxi-front"], [/ট্রেন|রেল/, "train-front"],
  [/লঞ্চ|নৌকা|জাহাজ|ফেরি/, "ship"], [/বিমান|ফ্লাইট/, "plane"], [/পেট্রোল|অকটেন|ডিজেল|জ্বালানি/, "fuel"],
  [/ভ্রমণ|বেড়ানো|ঘোরা/, "luggage"], [/বাসা|বাড়ি|ঘর/, "home"], [/যাতায়াত|বাস(?!া)|ভাড়া/, "bus"],
  [/বিদ্যুৎ|কারেন্ট/, "bolt"], [/গ্যাস/, "flame"], [/পানি|ওয়াসা/, "droplet"],
  [/আসবাব|ফার্নিচার/, "sofa"], [/মেরামত|সার্ভিসিং|মিস্ত্রি/, "wrench"], [/বিল/, "receipt-text"],
  [/ইন্টারনেট|ওয়াইফাই|ব্রডব্যান্ড/, "wifi"], [/মোবাইল|রিচার্জ|ফোন/, "phone"], [/ডিশ|কেবল|টিভি/, "tv"],
  [/ওষুধ|ঔষধ/, "pill"], [/হাসপাতাল|ক্লিনিক/, "hospital"], [/ডাক্তার|চিকিৎসা|স্বাস্থ্য/, "stethoscope"],
  [/বই|খাতা-কলম/, "book"], [/স্কুল|কলেজ|শিক্ষা|পড়া|টিউশন|কোচিং/, "graduation"],
  [/জুতা|স্যান্ডেল/, "footprints"], [/গয়না|সোনা|অলংকার/, "gem"], [/সেলুন|চুল|পার্লার/, "scissors"], [/পোশাক|জামা|কাপড়/, "shirt"],
  [/সিনেমা|বিনোদন|নাটক/, "film"], [/খেলা/, "trophy"], [/ঈদ|উৎসব|পূজা|কোরবানি/, "moon-star"],
  [/দান|যাকাত|সদকা|ফিতরা/, "hand-heart"], [/উপহার/, "gift"],
  [/বেতন|মাইনে|মজুরি/, "banknote"], [/ফ্রিল্যান্স|অফিস|চাকরি/, "briefcase"], [/ব্যবসা|দোকান/, "store"],
  [/সঞ্চয়|জমানো/, "piggy"], [/ঋণ|লোন|কিস্তি|ধার|বাকি/, "hand-coins"], [/ব্যাংক/, "bank"], [/বিকাশ|নগদ|রকেট/, "wallet-cards"],
  [/ট্যাক্স|সুদ|চার্জ|ফি\b/, "percent"], [/বিনিয়োগ|শেয়ার|লাভ/, "trending-up"],
  [/কৃষি|জমি|চাষ/, "tractor"], [/পশু|পোষা|গবাদি/, "paw"], [/বাচ্চা|শিশু/, "baby"], [/সিগারেট|পান/, "cigarette"],
  [/পরিবার|সংসার/, "users"],
];

/** A fitting icon for a category name, or null when nothing obvious matches. */
export function suggestIcon(name: string): string | null {
  const n = name.trim();
  if (!n) return null;
  for (const [re, icon] of RULES) if (re.test(n)) return icon;
  return null;
}
