'use client';

import { useState, useEffect, useCallback } from 'react';
import { getRuns } from '@/lib/api';
import type { Run } from '@/lib/types';

interface UseRunsResult {
  runs: Run[];
  total: number;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useRuns(skip = 0, limit = 50): UseRunsResult {
  const [runs, setRuns] = useState<Run[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRuns = useCallback(async () => {
    try {
      setError(null);
      const data = await getRuns(skip, limit);
      setRuns(data.runs);
      setTotal(data.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load runs'
      );
    } finally {
      setLoading(false);
    }
  }, [skip, limit]);

  // Initial fetch
  useEffect(() => {
    fetchRuns();
  }, [fetchRuns]);

  // Poll every 5s to pick up new runs automatically
  useEffect(() => {
    const interval = setInterval(fetchRuns, 5000);
    return () => clearInterval(interval);
  }, [fetchRuns]);

  return { runs, total, loading, error, refresh: fetchRuns };
}