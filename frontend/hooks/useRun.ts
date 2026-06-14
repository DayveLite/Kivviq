'use client';

import { useState, useEffect, useCallback } from 'react';
import { getRun } from '@/lib/api';
import type { RunDetail } from '@/lib/types';

interface UseRunResult {
  run: RunDetail | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useRun(runId: string): UseRunResult {
  const [run, setRun] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRun = useCallback(async () => {
    if (!runId) return;
    try {
      setError(null);
      const data = await getRun(runId);
      setRun(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load run'
      );
    } finally {
      setLoading(false);
    }
  }, [runId]);

  // Initial fetch
  useEffect(() => {
    fetchRun();
  }, [fetchRun]);

  // Poll every 2s while run is active
  useEffect(() => {
    if (run?.status !== 'running') return;
    const interval = setInterval(fetchRun, 2000);
    return () => clearInterval(interval);
  }, [run?.status, fetchRun]);

  return { run, loading, error, refresh: fetchRun };
}