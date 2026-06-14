'use client';

import { useEffect } from 'react';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: ErrorProps) {
  useEffect(() => {
    console.error('[Kivviq] Global error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
      <div className="bg-white border border-stone-200 rounded-lg p-8 max-w-md w-full">
        <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center mb-4">
          <span className="text-red-500 text-lg">✕</span>
        </div>

        <h1 className="text-lg font-semibold text-stone-900 mb-2">
          Something went wrong
        </h1>

        <p className="text-sm text-stone-500 mb-6">
          An unexpected error occurred. The error has been logged.
        </p>

        {error.message && (
          <div className="bg-stone-50 border border-stone-200 rounded-md p-3 mb-6">
            <p className="text-xs font-mono text-stone-600 break-all">
              {error.message}
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={reset}
            className="
              px-4 py-2 bg-orange-600 text-white text-sm font-medium
              rounded-lg hover:bg-orange-700 transition-colors
            "
          >
            Try again
          </button>
          <button
            onClick={() => window.location.href = '/runs'}
            className="
              px-4 py-2 border border-stone-200 text-stone-600 text-sm
              font-medium rounded-lg hover:border-stone-300
              hover:text-stone-900 transition-colors
            "
          >
            Go to runs
          </button>
        </div>
      </div>
    </div>
  );
}