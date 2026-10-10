'use client';

import { useEffect } from 'react';
import Link from 'next/link';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function RunDetailError({ error, reset }: ErrorProps) {
  useEffect(() => {
    console.error('[Kivviq] Run detail error:', error);
  }, [error]);

  return (
    <div className="p-6 max-w-4xl">
      <Link
        href="/runs"
        className="
          inline-flex items-center gap-1.5 text-sm text-stone-400
          hover:text-stone-700 transition-colors mb-6
        "
      >
        ← Back to runs
      </Link>

      <div className="bg-white border border-red-200 rounded-lg p-6">
        <h2 className="text-base font-semibold text-red-700 mb-2">
          Failed to load run
        </h2>

        <p className="text-sm text-stone-500 mb-4">
          This run could not be loaded. It may not exist or
          the backend may be unreachable.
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

          <Link
            href="/runs"
            className="
              px-3 py-1.5 border border-stone-200 text-stone-600
              text-sm font-medium rounded-lg hover:border-stone-300
              hover:text-stone-900 transition-colors
            "
          >
            All runs
          </Link>
        </div>
      </div>
    </div>
  );
}