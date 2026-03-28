import type { ReactNode } from "react";

export default function ParentLayout({ children }: { children: ReactNode }) {
    return (
        <div className="min-h-[100dvh] bg-gradient-to-br from-[#0f2a66] via-[#0c1838] to-[#0b0f1a] text-slate-100 antialiased">
            {children}
        </div>
    );
}
