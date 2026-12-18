import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Health } from '../types';

const POLL_MS = 60_000;

/** Polls /api/health/. `error` means the backend itself is unreachable. */
export function useHealth() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .health()
        .then((h) => alive && (setHealth(h), setError(null)))
        .catch(() => alive && setError('Backend unreachable'));
    load();
    const id = window.setInterval(load, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  return { health, error };
}
