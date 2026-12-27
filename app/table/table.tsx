'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

type UserRow = {
  id: number;
  name: string;
  email: string;
  status: 'unverified' | 'active' | 'blocked';
  last_login_at: string | null;
  created_at: string;
};

const LOGIN_PATH = '/auth/login';

export default function UsersTable() {
  const router = useRouter();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [actorId, setActorId] = useState<number | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(q = query) {
    setLoading(true);
    setError(null);
    try {
      const url = q.trim() ? `/api/users?q=${encodeURIComponent(q.trim())}` : '/api/users';
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        router.replace(LOGIN_PATH);
        return;
      }
      if (!res.ok) {
        setError(data.error ?? 'Load error');
        return;
      }
      const rows: UserRow[] = data.users ?? [];
      setUsers(rows);
      setActorId(data.actorId ?? null);
      const valid = new Set(rows.map((u) => u.id));
      setSelected((prev) => prev.filter((id) => valid.has(id)));
    } catch {
      setError('Не удалось загрузить пользователей');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggle(id: number) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAll() {
    setSelected(selected.length === users.length && users.length > 0 ? [] : users.map((u) => u.id));
  }

  async function mutate(method: 'PATCH' | 'DELETE', body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/users', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403 || data.selfAffected) {
        router.replace(LOGIN_PATH);
        return;
      }
      if (!res.ok) {
        setError(data.error ?? 'Action error');
        return;
      }
      setSelected([]);
      await load(query);
    } catch {
      setError('Не удалось выполнить действие');
    } finally {
      setBusy(false);
    }
  }

  const fmt = (v: string | null) => (v ? new Date(v).toLocaleString() : '—');
  const hasSel = selected.length > 0;

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-8">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Пользователи</h1>
            <p className="text-sm text-gray-500">
              Всего: {users.length}
              {hasSel ? ` · Выбрано: ${selected.length}` : ''}
            </p>
          </div>

          <Link
            href={LOGIN_PATH}
            onClick={() => {
              document.cookie = 'uid=; Max-Age=0; path=/';
            }}
            className="px-3.5 py-2 rounded-lg text-sm font-medium bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 transition"
          >
            Выйти
          </Link>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-200 flex flex-wrap gap-3 justify-between items-center bg-gray-50/60">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={!hasSel || busy}
                onClick={() => mutate('PATCH', { action: 'block', ids: selected })}
              >
                Block
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 transition disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={!hasSel || busy}
                onClick={() => mutate('PATCH', { action: 'unblock', ids: selected })}
              >
                Unblock
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-red-600 hover:bg-red-700 text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={!hasSel || busy}
                onClick={() => mutate('DELETE', { ids: selected })}
              >
                Delete
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-red-200 text-red-600 hover:bg-red-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={busy}
                onClick={() => mutate('DELETE', { mode: 'unverified' })}
              >
                Delete unverified
              </button>
            </div>

            <form
              className="flex gap-2 w-full sm:w-auto"
              onSubmit={(e) => {
                e.preventDefault();
                load(query);
              }}
            >
              <input
                type="search"
                className="w-full sm:w-64 px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск по имени или email..."
              />
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white transition disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={loading || busy}
              >
                Filter
              </button>
            </form>
          </div>

          {error && (
            <div className="mx-4 mt-4 px-3.5 py-2.5 rounded-lg text-sm text-red-700 bg-red-50 border border-red-200">
              {error}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      checked={users.length > 0 && selected.length === users.length}
                      onChange={toggleAll}
                    />
                  </th>
                  <th className="py-3 px-4 font-semibold">Name</th>
                  <th className="py-3 px-4 font-semibold">Email</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Last login</th>
                  <th className="py-3 px-4 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-gray-400">
                      Loading...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-10 text-gray-400">
                      Empty
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isBlocked = u.status === 'blocked';
                    const isChecked = selected.includes(u.id);

                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          isChecked
                            ? 'bg-blue-50/70'
                            : isBlocked
                              ? 'bg-gray-50/80 text-gray-400'
                              : 'hover:bg-gray-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            checked={isChecked}
                            onChange={() => toggle(u.id)}
                          />
                        </td>
                        <td
                          className={`py-3 px-4 font-medium ${
                            isBlocked ? 'line-through' : 'text-gray-900'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            {u.name}
                            {actorId === u.id && (
                              <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-blue-100 text-blue-700 no-underline">
                                you
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-gray-600">{u.email}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              u.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : u.status === 'blocked'
                                  ? 'bg-red-50 text-red-700 border border-red-200'
                                  : 'bg-gray-100 text-gray-700 border border-gray-200'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-gray-500 whitespace-nowrap">
                          {fmt(u.last_login_at)}
                        </td>
                        <td className="py-3 px-4 text-gray-500 whitespace-nowrap">
                          {fmt(u.created_at)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}