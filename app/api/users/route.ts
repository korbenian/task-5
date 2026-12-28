import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { pool } from '../../auth/pool';
import { canUserAccess } from '@/lib/session';

type UserStatus = 'unverified' | 'active' | 'blocked';
type User = { id: number; status: UserStatus };
type AuthResult =
  | { ok: true; actor: User }
  | { ok: false; status: 401 | 403; error: string; clearCookie: boolean };

async function getAuthActor(): Promise<AuthResult> {
  const cookieStore = await cookies();
  const rawId = cookieStore.get('uid')?.value;
  const id = Number(rawId);
  if (!rawId || !Number.isInteger(id) || id <= 0) {
    return {
      ok: false,
      status: 401,
      error: 'Session is missing or invalid. Please sign in again.',
      clearCookie: true,
    };
  }

  const res = await pool.query<User>(
    `SELECT id, status FROM public.users WHERE id = $1 LIMIT 1`,
    [id]
  );
  const actor = res.rows[0];
  if (!actor) {
    return {
      ok: false,
      status: 401,
      error: 'User account no longer exists. Session was cleared.',
      clearCookie: true,
    };
  }
  if (!canUserAccess(actor.status)) {
    return {
      ok: false,
      status: 403,
      error: 'Your account is blocked. Access to user management is denied.',
      clearCookie: true,
    };
  }

  return { ok: true, actor };
}

function authErrorResponse(auth: Extract<AuthResult, { ok: false }>) {
  const res = NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.clearCookie) {
    res.cookies.delete('uid');
  }
  return res;
}

function parseIds(input: unknown): number[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

export async function GET(req: Request) {
  const auth = await getAuthActor();
  if (!auth.ok) return authErrorResponse(auth);
  const { actor } = auth;

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const sort = url.searchParams.get('sort');
  const dir = url.searchParams.get('dir') === 'asc' ? 'ASC' : 'DESC';

  const orderBy =
    sort === 'name'
      ? `LOWER(name) ${dir}, id ASC`
      : sort === 'created'
        ? `created_at ${dir}, id DESC`
        : `last_login_at ${dir} NULLS LAST, id DESC`;

  const sql = q
    ? `SELECT id, name, email, status, last_login_at, created_at
       FROM public.users
       WHERE LOWER(name) LIKE $1 OR LOWER(email) LIKE $1
       ORDER BY ${orderBy}`
    : `SELECT id, name, email, status, last_login_at, created_at
       FROM public.users
       ORDER BY ${orderBy}`;

  const result = await pool.query(sql, q ? [`%${q}%`] : []);
  return NextResponse.json({
    users: result.rows,
    actorId: actor.id,
    sort: sort === 'name' || sort === 'created' ? sort : 'last_login',
    dir: dir.toLowerCase(),
  });
}

export async function PATCH(req: Request) {
  const auth = await getAuthActor();
  if (!auth.ok) return authErrorResponse(auth);
  const { actor } = auth;

  const body = await req.json().catch(() => null);
  const action = body?.action;
  const ids = parseIds(body?.ids);

  if ((action !== 'block' && action !== 'unblock') || ids.length === 0) {
    return NextResponse.json(
      { error: 'Invalid payload: specify action ("block" | "unblock") and at least one valid user ID.' },
      { status: 400 }
    );
  }

  let updatedIds: number[] = [];

  if (action === 'block') {
    const updated = await pool.query<{ id: number }>(
      `UPDATE public.users
       SET status_before_block = CASE
         WHEN status <> 'blocked' THEN status
         ELSE COALESCE(status_before_block, 'unverified')
       END,
       status = 'blocked'
       WHERE id = ANY($1::bigint[])
       RETURNING id`,
      [ids]
    );
    updatedIds = updated.rows.map((r) => r.id);
  } else {
    const updated = await pool.query<{ id: number }>(
      `UPDATE public.users
       SET status = CASE
         WHEN status = 'blocked' THEN COALESCE(status_before_block, 'unverified')
         ELSE status
       END,
       status_before_block = NULL
       WHERE id = ANY($1::bigint[])
       RETURNING id`,
      [ids]
    );
    updatedIds = updated.rows.map((r) => r.id);
  }

  const selfAffected = action === 'block' && updatedIds.includes(actor.id);
  const res = NextResponse.json({
    ok: true,
    updatedCount: updatedIds.length,
    selfAffected,
    reason: selfAffected
      ? 'You blocked your own account, so your session was terminated.'
      : undefined,
  });
  if (selfAffected) res.cookies.delete('uid');
  return res;
}

export async function DELETE(req: Request) {
  const auth = await getAuthActor();
  if (!auth.ok) return authErrorResponse(auth);
  const { actor } = auth;

  const body = await req.json().catch(() => null);
  const mode = body?.mode;

  if (mode === 'unverified') {
    const deleted = await pool.query<{ id: number }>(
      `DELETE FROM public.users WHERE status = 'unverified' RETURNING id`
    );
    const deletedIds = deleted.rows.map((r) => r.id);
    const selfAffected = deletedIds.includes(actor.id);
    const res = NextResponse.json({
      ok: true,
      deletedCount: deletedIds.length,
      selfAffected,
      reason: selfAffected
        ? 'Your own unverified account was deleted, so your session was terminated.'
        : undefined,
    });
    if (selfAffected) res.cookies.delete('uid');
    return res;
  }

  const ids = parseIds(body?.ids);
  if (ids.length === 0) {
    return NextResponse.json(
      { error: 'Invalid ids: provide at least one valid user ID to delete.' },
      { status: 400 }
    );
  }

  const deleted = await pool.query<{ id: number }>(
    `DELETE FROM public.users WHERE id = ANY($1::bigint[]) RETURNING id`,
    [ids]
  );
  const deletedIds = deleted.rows.map((r) => r.id);
  const selfAffected = deletedIds.includes(actor.id);
  const res = NextResponse.json({
    ok: true,
    deletedCount: deletedIds.length,
    selfAffected,
    reason: selfAffected
      ? 'You deleted your own account, so your session was terminated.'
      : undefined,
  });
  if (selfAffected) res.cookies.delete('uid');
  return res;
}