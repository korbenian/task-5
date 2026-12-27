'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';

function RePass() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token') ?? '';

  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'reset', token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? 'Ошибка');
      
      router.push('/auth/login');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white p-6 rounded-xl shadow-md space-y-4">
        <h1 className="text-xl font-semibold text-gray-800 text-center">Новый пароль</h1>
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Новый пароль"
          className="w-full px-3 py-2 border text-gray-800 border-gray-300 rounded-lg text-sm"
        />
        {error && <p className="text-sm text-red-600 bg-red-50 p-2 rounded-lg">{error}</p>}
        <button disabled={loading || !token} className="w-full py-2.5 bg-blue-600 text-white rounded-lg text-sm disabled:opacity-50">
          {loading ? 'Сохранение...' : 'Сохранить пароль'}
        </button>
        <Link href="/auth/login" className="block text-center text-sm text-blue-600 hover:underline">
          Назад ко входу
        </Link>
      </form>
    </div>
  );
}

export default function ResetPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-sm text-gray-500">Загрузка...</div>}>
      <RePass />
    </Suspense>
  );
}