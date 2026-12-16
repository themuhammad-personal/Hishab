import { describe, expect, it } from "vitest";
import { CATEGORY_ICONS, iconExists } from "@/components/Icon";
import { defaultCategories, WALLET_TYPES } from "../defaults";
import { ICON_GROUPS, suggestIcon } from "../iconmap";

describe("category icons", () => {
  it("every icon offered in the picker can be drawn, and none is listed twice", () => {
    expect(CATEGORY_ICONS.length).toBeGreaterThan(120);
    expect(new Set(CATEGORY_ICONS).size).toBe(CATEGORY_ICONS.length);
    for (const name of CATEGORY_ICONS) expect(iconExists(name), name).toBe(true);
    expect(ICON_GROUPS.every((g) => g.title && g.icons.length > 0)).toBe(true);
  });
  it("icons stored by earlier versions (default categories, wallet types) are still valid", () => {
    for (const c of defaultCategories()) expect(iconExists(c.icon), c.icon).toBe(true);
    for (const w of WALLET_TYPES) expect(iconExists(w.icon), w.icon).toBe(true);
  });
  it("a category name suggests a fitting icon, and only an icon that exists", () => {
    expect(suggestIcon("মাছ ও মাংস")).toBe("fish");
    expect(suggestIcon("রিকশা ভাড়া")).toBe("bike");
    expect(suggestIcon("বাসা ভাড়া")).toBe("home");
    expect(suggestIcon("ওষুধ")).toBe("pill");
    expect(suggestIcon("যাকাত")).toBe("hand-heart");
    expect(suggestIcon("xyz")).toBeNull();
    for (const n of ["বাজার সদাই", "স্কুল", "বিদ্যুৎ বিল", "বিকাশ চার্জ", "ঈদ", "সঞ্চয়", "কিস্তি"]) expect(iconExists(suggestIcon(n)!), n).toBe(true);
  });
});
