'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';

export default function ForgetPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    setResetUrl(null);

    try {
      const res = await fetch('/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'forgot', email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Ошибка');
        return;
      }
      setMessage(data.message ?? 'Ссылка для сброса готова');
      setResetUrl(data.resetUrl ?? null);
    } catch {
      setError('Не удалось связаться с сервером');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-white border border-gray-200 p-6 rounded-xl shadow-sm space-y-4"
      >
        <h1 className="text-xl font-semibold text-gray-900 text-center">Восстановление пароля</h1>

        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        />

        {message && (
          <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg">
            {message}
          </p>
        )}

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 p-2.5 rounded-lg">
            {error}
          </p>
        )}

        <button
          disabled={loading}
          className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg text-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Отправка...' : 'Отправить ссылку'}
        </button>

        {resetUrl && (
          <a
            href={resetUrl}
            className="block text-center text-sm text-blue-600 underline break-all"
          >
            Открыть сброс пароля
          </a>
        )}

        <Link href="/auth/login" className="block text-center text-sm text-blue-600 hover:underline">
          Назад ко входу
        </Link>
      </form>
    </main>
  );
}