// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { emptyLedger } from "@/lib/defaults";
import { AppProvider } from "@/lib/store";
import { Shell } from "../Shell";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
let where = "/";
const fetchSpy = vi.fn(async () => new Response("{}", { status: 404 }));

function Probe() {
  const l = useLocation();
  useEffect(() => { where = l.pathname + l.search; }, [l]);
  return null;
}

const flush = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const until = async (ok: () => unknown, tries = 60) => {
  for (let i = 0; i < tries && !ok(); i++) await flush(25);
  if (!ok()) throw new Error("timed out waiting for the UI");
};

async function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root.render(<MemoryRouter><AppProvider><Shell><p>পেজ</p></Shell><Probe /></AppProvider></MemoryRouter>); });
  await until(() => q('nav[aria-label="নিচের মেনু"]'));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  where = "/";
  fetchSpy.mockClear();
  Object.defineProperty(window, "matchMedia", {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), configurable: true,
  });
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const q = <T extends Element>(sel: string) => document.querySelector<T>(sel);
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const click = (el: Element | null | undefined) => act(async () => { (el as HTMLElement).click(); });
const type = async (el: HTMLTextAreaElement, v: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
};
const openMunshi = async () => {
  await click(q('nav[aria-label="নিচের মেনু"] button[aria-label="মুনশিকে বলুন"]'));
  await until(() => q('textarea[aria-label="মুনশিকে লিখুন"]'));
  return q<HTMLTextAreaElement>('textarea[aria-label="মুনশিকে লিখুন"]')!;
};
const tell = async (ta: HTMLTextAreaElement, text: string) => {
  await type(ta, text);
  await act(async () => { ta.form!.requestSubmit(); });
  await flush(520);
};

describe("shell", () => {
  it("dock: three places, one contextual ＋, and মুনশি in the right-thumb seat — no duplicate entry points", async () => {
    await mount();
    const dock = q('nav[aria-label="নিচের মেনু"]')!;
    const seats = [...dock.querySelectorAll("a, button")];
    expect(seats.length).toBe(5);
    expect(seats[4].getAttribute("aria-label")).toBe("মুনশিকে বলুন");
    expect(dock.querySelectorAll('button[aria-label="নতুন হিসাব"]').length).toBe(1);
    // one add and one assistant control per layout: the dock (phones) and the sidebar/corner (wide screens) are never visible together
    expect(all("button").filter((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").includes("নতুন হিসাব")).length).toBe(2);
    expect(all('button[aria-label="মুনশিকে বলুন"]').length).toBe(2);
  });

  it("there is no “আরও” sheet: the menu button opens a left sidebar with every section", async () => {
    await mount();
    expect(all("button").some((b) => b.textContent?.trim() === "আরও")).toBe(false);
    await click(q('button[aria-label="সাইডবার খুলুন"]'));
    const drawer = q('[role="dialog"][aria-label="সাইডবার"]')!;
    expect(drawer).toBeTruthy();
    for (const label of ["হোম", "লেনদেন", "বাকির খাতা", "ওয়ালেট", "কেনার তালিকা", "বাজেট", "রিপোর্ট", "ক্যাটাগরি", "সেটিংস"]) expect(drawer.textContent).toContain(label);
    expect(drawer.className).toContain("left-0");
    await click([...drawer.querySelectorAll("a")].find((a) => a.textContent?.includes("রিপোর্ট")));
    await flush(20);
    expect(where).toBe("/reports");
    expect(q('[role="dialog"][aria-label="সাইডবার"]')).toBeNull();
  });

  it("cloud sync is gone: no sync wording anywhere in the shell, and the app never touches the network", async () => {
    await mount();
    await click(q('button[aria-label="সাইডবার খুলুন"]'));
    expect(document.body.textContent).not.toMatch(/সিঙ্ক|sync|ক্লাউড/i);
    expect(document.body.textContent).toContain("শুধু এই ডিভাইসে");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("an older install opens with its data untouched; the leftover sync key is removed", async () => {
    const old = emptyLedger();
    old.transactions.push({ id: "t-old", kind: "expense", title: "পুরোনো বাজার", amount: 123400, categoryId: old.categories.find((c) => c.kind === "expense")!.id, walletId: null, date: "2025-01-05", dueDirection: "payable", createdAt: 5, updatedAt: 5 });
    const raw = JSON.stringify(old);
    localStorage.setItem("hishab:ledger:v1", raw);
    localStorage.setItem("hishab:ledger-id", "0f8fad5b-d9cb-469f-a165-70867728950e");
    localStorage.setItem("hishab:server-version", "7");
    localStorage.setItem("hishab:settings", JSON.stringify({ theme: "dark", digits: "en" }));
    await mount();
    await flush(30);
    expect(localStorage.getItem("hishab:ledger:v1")).toBe(raw);
    expect(localStorage.getItem("hishab:ledger-id")).toBeNull();
    expect(localStorage.getItem("hishab:server-version")).toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("মুনশি: writes an expense voucher, confirms it, and the ledger gets it", async () => {
    await mount();
    const ta = await openMunshi();
    await tell(ta, "আজ বাজারে ৫০০ টাকা খরচ");
    expect(document.body.textContent).toContain("নতুন খরচ");
    expect(JSON.parse(localStorage.getItem("hishab:ledger:v1")!).transactions.length).toBe(0); // a voucher is not an entry
    await click(all("button").find((b) => b.textContent?.includes("খাতায় তুলুন")));
    await flush(10);
    const saved = JSON.parse(localStorage.getItem("hishab:ledger:v1")!);
    expect(saved.transactions.length).toBe(1);
    expect(saved.transactions[0].amount).toBe(50000);
    expect(document.body.textContent).toContain("খাতায় উঠল");
  });

  it("মুনশি keeps the thread: a missing amount is asked for, a bare number completes it, “হ্যাঁ” confirms", async () => {
    await mount();
    const ta = await openMunshi();
    await tell(ta, "রিকশা ভাড়া দিলাম");
    expect(document.body.textContent).toMatch(/পরিমাণটা কত/);
    await tell(ta, "৬০");
    expect(document.body.textContent).toContain("নতুন খরচ");
    await tell(ta, "হ্যাঁ");
    const saved = JSON.parse(localStorage.getItem("hishab:ledger:v1")!);
    expect(saved.transactions.length).toBe(1);
    expect(saved.transactions[0].amount).toBe(6000);
  });

  it("মুনশি: harmless commands run on their own (theme), and navigation closes the panel first", async () => {
    await mount();
    const ta = await openMunshi();
    await tell(ta, "ডার্ক মোড চালু করো");
    expect(JSON.parse(localStorage.getItem("hishab:settings")!).theme).toBe("dark");

    await tell(ta, "রিপোর্ট দেখাও");
    expect(q('[role="dialog"][aria-label^="মুনশি"]')).toBeNull();
    await flush(400);
    expect(where).toBe("/reports");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
