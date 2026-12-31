import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { canUserAccess, getUniqIdValue, normalizeEmail } from '@/lib/session';
import { pool } from './pool';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthBody {
  name?: string;
  email?: string;
  password?: string;
  token?: string;
  mode: AuthMode;
  remember?: boolean;
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function parseMode(value: unknown): AuthMode | null {
  if (
    value === 'login' ||
    value === 'register' ||
    value === 'forgot' ||
    value === 'reset'
  ) {
    return value;
  }
  return null;
}

function getAppOrigin(req: Request): string {
  return (
    req.headers.get('origin') ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3000'
  );
}

export async function POST(req: Request) {
  let body: AuthBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const mode = parseMode(body.mode);
  if (!mode) {
    return NextResponse.json({ error: 'Invalid mode' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const remember = Boolean(body.remember);
  const normalizedEmail = normalizeEmail(email);

  if (mode === 'forgot') {
    if (!normalizedEmail) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    const found = await pool.query<{ id: number }>(
      `SELECT id FROM public.users WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedEmail]
    );

    let resetUrl: string | undefined;

    if (found.rows[0]) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = sha256(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

      await pool.query(
        `UPDATE public.users
         SET reset_token_hash = $1, reset_expires_at = $2
         WHERE id = $3`,
        [tokenHash, expiresAt, found.rows[0].id]
      );

      resetUrl = `${getAppOrigin(req)}/auth/reset?token=${rawToken}`;
      console.log(`Reset link: ${resetUrl}`);
    }

    return NextResponse.json({
      ok: true,
      message: 'Если аккаунт существует, ссылка для сброса готова',
      ...(resetUrl ? { resetUrl } : {}),
    });
  }

  if (mode === 'reset') {
    if (!token || password.length ===0) {
      return NextResponse.json(
        { error: 'Token and password (min 6 chars) are required' },
        { status: 400 }
      );
    }

    const tokenHash = sha256(token);
    const found = await pool.query<{ id: number }>(
      `SELECT id
       FROM public.users
       WHERE reset_token_hash = $1
         AND reset_expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    const user = found.rows[0];
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 400 }
      );
    }

    const passwordHash = sha256(password);
    await pool.query(
      `UPDATE public.users
       SET password_hash = $1, reset_token_hash = NULL, reset_expires_at = NULL
       WHERE id = $2`,
      [passwordHash, user.id]
    );

    return NextResponse.json({ ok: true });
  }

  if (!normalizedEmail || !password.trim()) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }

  if (mode === 'register') {
    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }
if (password.length === 0) {
    return NextResponse.json({ error: 'Password is required' }, { status: 400 });
  }
    const passwordHash = sha256(password);
    const verifyToken = getUniqIdValue();

    try {
      const result = await pool.query(
        `INSERT INTO public.users (name, email, password_hash, status, verify_token, last_login_at)
         VALUES ($1, $2, $3, 'unverified', $4, NULL)
         RETURNING id, name, email, status`,
        [name, normalizedEmail, passwordHash, verifyToken]
      );
      const user = result.rows[0];

      const res = NextResponse.json({ ok: true, user }, { status: 201 });
      res.cookies.set('uid', String(user.id), {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
        ...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
      });
      return res;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        return NextResponse.json({ error: 'Email already exists' }, { status: 409 });
      }
      return NextResponse.json({ error: 'Database error' }, { status: 500 });
    }
  }

  const found = await pool.query(
    `SELECT id, name, email, password_hash, status
     FROM public.users
     WHERE LOWER(email) = $1
     LIMIT 1`,
    [normalizedEmail]
  );
  const user = found.rows[0];

  if (!user || user.password_hash !== sha256(password)) {
    return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
  }
  if (!canUserAccess(user.status)) {
    return NextResponse.json(
      { error: 'Account is blocked. Sign-in is denied.' },
      { status: 403 }
    );
  }

  await pool.query(`UPDATE public.users SET last_login_at = NOW() WHERE id = $1`, [user.id]);

  const res = NextResponse.json({
    ok: true,
    user: { id: user.id, name: user.name, email: user.email, status: user.status },
  });
  res.cookies.set('uid', String(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    ...(remember ? { maxAge: 60 * 60 * 24 * 30 } : {}),
  });
  return res;
}