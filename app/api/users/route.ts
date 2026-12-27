import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { pool } from '../../auth/pool';
import { canUserAccess } from '@/lib/session';

type User = { id: number; status: 'unverified' | 'active' | 'blocked' };

async function getUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const rawId = cookieStore.get('uid')?.value;
  const id = Number(rawId);
  if (!rawId || !Number.isInteger(id) || id <= 0) return null;

  const res = await pool.query<User>(
    `SELECT id, status FROM public.users WHERE id = $1 LIMIT 1`,
    [id]
  );
  const actor = res.rows[0];
  if (!actor || !canUserAccess(actor.status)) return null;
  return actor;
}

function unauthorized() {
  const res = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  res.cookies.delete('uid');
  return res;
}

function parseIds(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

export async function GET(req: Request) {
  const actor = await getUser();
  if (!actor) return unauthorized();

  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().toLowerCase();
  const sql = q
    ? `SELECT id, name, email, status, last_login_at, created_at
       FROM public.users
       WHERE LOWER(name) LIKE $1 OR LOWER(email) LIKE $1
       ORDER BY last_login_at DESC NULLS LAST, id DESC`
    : `SELECT id, name, email, status, last_login_at, created_at
       FROM public.users
       ORDER BY last_login_at DESC NULLS LAST, id DESC`;

  const result = await pool.query(sql, q ? [`%${q}%`] : []);
  return NextResponse.json({ users: result.rows, actorId: actor.id });
}

export async function PATCH(req: Request) {
  const actor = await getUser();
  if (!actor) return unauthorized();

  const body = await req.json().catch(() => null);
  const action = body?.action;
  const ids = parseIds(body?.ids);

  if ((action !== 'block' && action !== 'unblock') || ids.length === 0) {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const nextStatus = action === 'block' ? 'blocked' : 'active';
  await pool.query(
    `UPDATE public.users SET status = $1 WHERE id = ANY($2::bigint[])`,
    [nextStatus, ids]
  );

  const selfAffected = action === 'block' && ids.includes(actor.id);
  const res = NextResponse.json({ ok: true, selfAffected });
  if (selfAffected) res.cookies.delete('uid');
  return res;
}

export async function DELETE(req: Request) {
  const actor = await getUser();
  if (!actor) return unauthorized();

  const body = await req.json().catch(() => null);
  const mode = body?.mode;

  if (mode === 'unverified') {
    const deleted = await pool.query<{ id: number }>(
      `DELETE FROM public.users WHERE status = 'unverified' RETURNING id`
    );
    const deletedIds = deleted.rows.map((r) => r.id);
    const selfAffected = deletedIds.includes(actor.id);
    const res = NextResponse.json({ ok: true, selfAffected });
    if (selfAffected) res.cookies.delete('uid');
    return res;
  }

  const ids = parseIds(body?.ids);
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Invalid ids' }, { status: 400 });
  }

  await pool.query(`DELETE FROM public.users WHERE id = ANY($1::bigint[])`, [ids]);
  const selfAffected = ids.includes(actor.id);
  const res = NextResponse.json({ ok: true, selfAffected });
  if (selfAffected) res.cookies.delete('uid');
  return res;
}