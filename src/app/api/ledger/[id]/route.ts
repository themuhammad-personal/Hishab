import { db, ensureLedgersTable } from "@/db";
import { ledgers } from "@/db/schema";
import { validateLedger } from "@/lib/backup";
import { SYNC_KEY_RE } from "@/lib/defaults";
import { eq, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const ID = SYNC_KEY_RE;
const NO_STORE = { "cache-control": "no-store" };
const MAX_BYTES = 8_000_000;

type Ctx = { params: Promise<{ id: string }> };

async function getLedger(_req: NextRequest, { params }: Ctx) {
  await ensureLedgersTable();
  const { id } = await params;
  if (!ID.test(id)) return Response.json({ error: "invalid id" }, { status: 400, headers: NO_STORE });
  const [row] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
  if (!row) return Response.json({ error: "not found" }, { status: 404, headers: NO_STORE });
  return Response.json(
    { data: row.data, version: row.version, updatedAt: row.updatedAt },
    { headers: { "cache-control": "no-store" } },
  );
}

async function putLedger(req: NextRequest, { params }: Ctx) {
  await ensureLedgersTable();
  const { id } = await params;
  if (!ID.test(id)) return Response.json({ error: "invalid id" }, { status: 400, headers: NO_STORE });
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413, headers: NO_STORE });
  const text = await req.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413, headers: NO_STORE });
  let body: { data?: unknown; baseVersion?: number };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400, headers: NO_STORE });
  }
  const problems = validateLedger(body.data);
  if (problems.length) return Response.json({ error: "invalid ledger", problems }, { status: 422, headers: NO_STORE });
  if (!body || typeof body !== "object") return Response.json({ error: "invalid json" }, { status: 400, headers: NO_STORE });
  const baseVersion = Number.isInteger(body.baseVersion) ? (body.baseVersion as number) : 0;

  const [existing] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
  if (!existing) {
    await db.insert(ledgers).values({ id, data: body.data as object, version: 1 }).onConflictDoNothing();
    return Response.json({ version: 1 }, { headers: NO_STORE });
  }
  if (existing.version !== baseVersion) {
    return Response.json({ data: existing.data, version: existing.version }, { status: 409, headers: NO_STORE });
  }
  // optimistic concurrency: only update if nobody else bumped the version meanwhile
  const updated = await db
    .update(ledgers)
    .set({ data: body.data as object, version: sql`${ledgers.version} + 1`, updatedAt: new Date() })
    .where(sql`${ledgers.id} = ${id} and ${ledgers.version} = ${baseVersion}`)
    .returning({ version: ledgers.version });
  if (!updated.length) {
    const [fresh] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
    return Response.json({ data: fresh.data, version: fresh.version }, { status: 409, headers: NO_STORE });
  }
  return Response.json({ version: updated[0].version }, { headers: NO_STORE });
}

/**
 * Light per-IP throttle (240 requests/minute). Sync keys are 122-bit random, so this is not about guessing —
 * it keeps a runaway client or a scripted flood from hammering the database. In-memory: per server instance.
 */
const hits = new Map<string, { n: number; reset: number }>();
function throttled(req: NextRequest): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const h = hits.get(ip);
  if (!h || h.reset < now) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  return ++h.n > 240;
}

/** Database problems are logged server-side only; clients get a generic message. */
function guard(fn: (req: NextRequest, ctx: Ctx) => Promise<Response>) {
  return async (req: NextRequest, ctx: Ctx) => {
    if (throttled(req)) return Response.json({ error: "too many requests" }, { status: 429, headers: { ...NO_STORE, "retry-after": "30" } });
    try {
      return await fn(req, ctx);
    } catch (err) {
      console.error("[ledger api]", err instanceof Error ? err.message : "unknown error");
      return Response.json({ error: "server error" }, { status: 500, headers: NO_STORE });
    }
  };
}

export const GET = guard(getLedger);
export const PUT = guard(putLedger);
