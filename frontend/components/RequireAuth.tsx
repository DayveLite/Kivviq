'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function RequireAuth({ children }: { children: React.ReactNode }) {
    const router = useRouter();

    useEffect(() => {
        const isAuthenticated = localStorage.getItem('kivviq_authenticated') === 'true';
        if (!isAuthenticated) {
            router.replace('/signin');
        }
    }, [router]);

    return <>{children}</>;
}
