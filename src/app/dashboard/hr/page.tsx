'use client';

import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import HrModule from './HrModule';

export default function HrPage() {
    return (
        <Suspense
            fallback={
                <div className="flex justify-center py-24">
                    <Loader2 className="h-8 w-8 text-amber-500 animate-spin" />
                </div>
            }
        >
            <HrModule />
        </Suspense>
    );
}
