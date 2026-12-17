import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { sessionUser } from "../../../shared/server/auth";
import { sameOrigin } from "../../../shared/server/auth-config";
import { readNotebookBackup, mergeNotebookBackup } from "../../../shared/notebook-backup";

// Apuntes en Cloudflare D1 (tabla annienexus_notes), uno por usuario e id.
type Row = { id: string; text: string; topic: string | null; created_at: string };
type D1 = { prepare(q: string): { bind(...v: unknown[]): { all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> } }; batch(s: unknown[]): Promise<unknown> };
const db = () => (getCloudflareContext().env as { DB?: D1 }).DB ?? null;
const noStore = { "Cache-Control": "no-store" };

async function context(request: Request) {
  const d = db();
  if (!d) return { error: NextResponse.json({ error: "Acceso pendiente." }, { status: 503, headers: noStore }) };
  const user = await sessionUser(request.headers);
  if (!user) return { error: NextResponse.json({ error: "Se requiere una cuenta autorizada." }, { status: 401, headers: noStore }) };
  return { db: d, user };
}
async function read(d: D1, userId: string) {
  const { results } = await d.prepare("select id, text, topic, created_at from annienexus_notes where user_id = ? order by created_at desc").bind(userId).all<Row>();
  return results.map(n => ({ id: n.id, text: n.text, topic: n.topic ?? "", at: new Date(n.created_at).toISOString() }));
}

export async function GET(request: Request) {
  try { const ctx = await context(request); if ("error" in ctx) return ctx.error; return NextResponse.json({ notes: await read(ctx.db, ctx.user.id) }, { headers: noStore }); }
  catch { return NextResponse.json({ error: "No se pudieron leer tus apuntes. Inténtalo de nuevo." }, { status: 503, headers: noStore }); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  try {
    const ctx = await context(request); if ("error" in ctx) return ctx.error;
    const incoming = readNotebookBackup(await request.text()).map(n => ({ ...n, at: new Date(n.at).toISOString() }));
    const existing = await read(ctx.db, ctx.user.id);
    mergeNotebookBackup(existing, incoming);
    const ids = new Set(existing.map(n => n.id)), fresh = incoming.filter(n => !ids.has(n.id));
    if (fresh.length) await ctx.db.batch(fresh.map(n => ctx.db.prepare("insert into annienexus_notes (user_id, id, text, topic, created_at) values (?, ?, ?, ?, ?)").bind(ctx.user.id, n.id, n.text, n.topic ?? null, n.at)));
    return NextResponse.json({ notes: await read(ctx.db, ctx.user.id) }, { headers: noStore });
  } catch (error) { return NextResponse.json({ error: error instanceof Error && error.message.length <= 240 ? error.message : "No se guardaron los apuntes. Revisa la copia, el límite de 50 y posibles versiones distintas." }, { status: 400, headers: noStore }); }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  try {
    const ctx = await context(request); if ("error" in ctx) return ctx.error;
    const id = new URL(request.url).searchParams.get("id");
    if (!id || id.length > 100) return NextResponse.json({ error: "Apunte inválido." }, { status: 400 });
    await ctx.db.prepare("delete from annienexus_notes where user_id = ? and id = ?").bind(ctx.user.id, id).run();
    return NextResponse.json({ notes: await read(ctx.db, ctx.user.id) }, { headers: noStore });
  } catch { return NextResponse.json({ error: "No se pudo eliminar el apunte." }, { status: 503, headers: noStore }); }
}
