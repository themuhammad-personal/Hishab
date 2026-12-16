import { db } from "@/db";
import { ledgers } from "@/db/schema";
import { validateLedger } from "@/lib/backup";
import { eq, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const ID = /^[0-9a-f-]{32,40}$/;
const MAX_BYTES = 8_000_000;

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!ID.test(id)) return Response.json({ error: "invalid id" }, { status: 400 });
  const [row] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
  if (!row) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(
    { data: row.data, version: row.version, updatedAt: row.updatedAt },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  if (!ID.test(id)) return Response.json({ error: "invalid id" }, { status: 400 });
  const text = await req.text();
  if (text.length > MAX_BYTES) return Response.json({ error: "too large" }, { status: 413 });
  let body: { data?: unknown; baseVersion?: number };
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  const problems = validateLedger(body.data);
  if (problems.length) return Response.json({ error: "invalid ledger", problems }, { status: 422 });
  const baseVersion = Number.isInteger(body.baseVersion) ? (body.baseVersion as number) : 0;

  const [existing] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
  if (!existing) {
    await db.insert(ledgers).values({ id, data: body.data as object, version: 1 }).onConflictDoNothing();
    return Response.json({ version: 1 });
  }
  if (existing.version !== baseVersion) {
    return Response.json({ data: existing.data, version: existing.version }, { status: 409 });
  }
  // optimistic concurrency: only update if nobody else bumped the version meanwhile
  const updated = await db
    .update(ledgers)
    .set({ data: body.data as object, version: sql`${ledgers.version} + 1`, updatedAt: new Date() })
    .where(sql`${ledgers.id} = ${id} and ${ledgers.version} = ${baseVersion}`)
    .returning({ version: ledgers.version });
  if (!updated.length) {
    const [fresh] = await db.select().from(ledgers).where(eq(ledgers.id, id)).limit(1);
    return Response.json({ data: fresh.data, version: fresh.version }, { status: 409 });
  }
  return Response.json({ version: updated[0].version });
}
