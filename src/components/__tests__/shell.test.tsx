// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

let pathname = "/";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

import { AppProvider } from "@/lib/store";
import { Shell } from "../Shell";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;

const flush = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), configurable: true,
  });
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<AppProvider><Shell><p>পেজ</p></Shell></AppProvider>); });
  await flush(20);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const q = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const click = (el: Element | null) => act(async () => { (el as HTMLElement).click(); });
const type = async (el: HTMLTextAreaElement, v: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
};

describe("shell", () => {
  it("renders the dock with the assistant in the middle and no duplicate add buttons", () => {
    expect(q('button[aria-label="সহকারী খুলুন"]')).toBeTruthy();
    // one "new entry" button visible per context: the contextual FAB (desktop sidebar button is a separate, desktop-only control)
    const adds = [...document.querySelectorAll("button")].filter((b) => b.textContent?.includes("নতুন হিসাব"));
    expect(adds.length).toBe(2); // sidebar (lg+) and FAB (below lg) — never visible together
  });

  it("More opens a bottom sheet (not a left drawer) with the remaining sections", async () => {
    const more = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "আরও");
    await click(more!);
    const dlg = q('[role="dialog"]');
    expect(dlg?.textContent).toContain("কেনার তালিকা");
    expect(dlg?.textContent).toContain("সেটিংস");
    expect(q(".anim-drawer")).toBeNull();
  });

  it("assistant: writes an expense draft, confirms it, and the ledger gets it", async () => {
    await click(q('button[aria-label="সহকারী খুলুন"]'));
    const ta = q<HTMLTextAreaElement>('textarea[aria-label="সহকারীকে লিখুন"]')!;
    expect(ta).toBeTruthy();
    await type(ta, "আজ বাজারে ৫০০ টাকা খরচ");
    await act(async () => { ta.form!.requestSubmit(); });
    await flush(500);
    expect(document.body.textContent).toContain("নতুন খরচ");
    const confirm = [...document.querySelectorAll("button")].find((b) => b.textContent?.includes("নিশ্চিত করুন"));
    await click(confirm!);
    await flush(10);
    const saved = JSON.parse(localStorage.getItem("hishab:ledger:v1")!);
    expect(saved.transactions.length).toBe(1);
    expect(saved.transactions[0].amount).toBe(50000);
  });

  it("assistant: auto commands run without a confirm tap (theme) and navigation closes the panel first", async () => {
    await click(q('button[aria-label="সহকারী খুলুন"]'));
    const ta = q<HTMLTextAreaElement>('textarea[aria-label="সহকারীকে লিখুন"]')!;
    await type(ta, "ডার্ক মোড চালু করো");
    await act(async () => { ta.form!.requestSubmit(); });
    await flush(500);
    expect(JSON.parse(localStorage.getItem("hishab:settings")!).theme).toBe("dark");

    await type(ta, "রিপোর্ট দেখাও");
    await act(async () => { ta.form!.requestSubmit(); });
    await flush(500);
    expect(q('[role="dialog"][aria-label="হিসাব সহকারী"]')).toBeNull();
    await flush(400);
    expect(push).toHaveBeenCalledWith("/reports");
  });
});
