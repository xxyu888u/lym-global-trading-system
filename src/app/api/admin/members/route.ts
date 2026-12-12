import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { hasAdminAccess } from "@/lib/admin-auth";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  if (!(await hasAdminAccess())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const status = request.nextUrl.searchParams.get("status");
  if (status && !["pending", "active", "suspended"].includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const requestedLimit = Number(request.nextUrl.searchParams.get("limit") || "50");
  const limit = Number.isInteger(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;

  try {
    const result = await getPool().query(
      `SELECT id, email, display_name, role, status, created_at, updated_at
       FROM member_profiles
       WHERE ($1::text IS NULL OR status = $1)
       ORDER BY created_at DESC
       LIMIT $2`,
      [status, limit]
    );
    return NextResponse.json({ members: result.rows, limit });
  } catch {
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!(await hasAdminAccess())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (
    !body ||
    typeof body.id !== "string" ||
    !UUID.test(body.id) ||
    !["active", "suspended"].includes(body.status)
  ) {
    return NextResponse.json({ error: "Invalid member update" }, { status: 400 });
  }

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(
      "SELECT id, role, status FROM member_profiles WHERE id = $1 FOR UPDATE",
      [body.id]
    );

    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const previous = current.rows[0];
    if (previous.role === "admin") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Admin accounts cannot be changed through this endpoint" }, { status: 403 });
    }

    if (previous.status === body.status) {
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, member: { id: previous.id, status: previous.status }, unchanged: true });
    }

    const updated = await client.query(
      "UPDATE member_profiles SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING id, status, updated_at",
      [body.status, body.id]
    );
    await client.query(
      "INSERT INTO audit_events(event_type, subject_id, metadata) VALUES($1, $2, $3)",
      ["member.status_changed", body.id, JSON.stringify({ previous_status: previous.status, new_status: body.status })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, member: updated.rows[0] });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Service temporarily unavailable" }, { status: 503 });
  } finally {
    client.release();
  }
}
