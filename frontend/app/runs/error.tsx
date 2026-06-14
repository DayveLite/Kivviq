'use client';

import { useEffect } from 'react';
import Link from 'next/link';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function RunsError({ error, reset }: ErrorProps) {
  useEffect(() => {
    console.error('[Kivviq] Runs page error:', error);
  }, [error]);

  return (
    <div className="p-6">
      <div className="bg-white border border-red-200 rounded-lg p-6 max-w-lg">
        <h2 className="text-base font-semibold text-red-700 mb-2">
          Failed to load runs
        </h2>

        <p className="text-sm text-stone-500 mb-4">
          Could not connect to the Kivviq backend.
          Make sure the backend is running on port 8000.
        </p>

        {error.message && (
          <div className="bg-stone-50 border border-stone-200 rounded p-3 mb-4">
            <p className="text-xs font-mono text-stone-600 break-all">
              {error.message}
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={reset}
            className="
              px-3 py-1.5 bg-orange-600 text-white text-sm
              font-medium rounded-lg hover:bg-orange-700
              transition-colors
            "
          >
            Retry
          </button>
        </div>

        <div className="mt-5 pt-4 border-t border-stone-100">
          <p className="text-xs text-stone-400 font-mono">
            Start backend: cd backend &amp;&amp; python main.py
          </p>
        </div>
      </div>
    </div>
  );
}