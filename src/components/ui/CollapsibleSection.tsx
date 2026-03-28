'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
    title: string;
    icon?: React.ReactNode;
    children: React.ReactNode;
    /** Ouvert par défaut (true) */
    defaultOpen?: boolean;
    /** Badge affiché à droite du titre (ex: count, status) */
    badge?: React.ReactNode;
    /** Classes supplémentaires sur le conteneur extérieur */
    className?: string;
    /** Variante visuelle */
    variant?: 'default' | 'subtle' | 'accent';
}

/**
 * Section repliable / accordéon.
 * Utilisé sur toutes les pages longues du dashboard.
 *
 * @example
 * <CollapsibleSection title="Mouvements du jour" icon={<Clock />} defaultOpen={false}>
 *   …contenu…
 * </CollapsibleSection>
 */
export function CollapsibleSection({
    title,
    icon,
    children,
    defaultOpen = true,
    badge,
    className = '',
    variant = 'default',
}: CollapsibleSectionProps) {
    const [open, setOpen] = useState(defaultOpen);

    const headerBase =
        'w-full flex items-center justify-between px-5 py-3.5 transition-colors duration-150 select-none cursor-pointer';

    const variantStyles: Record<string, string> = {
        default: 'bg-white/3 hover:bg-white/5 border border-white/10',
        subtle:  'bg-transparent hover:bg-white/3 border border-white/5',
        accent:  'bg-violet-500/5 hover:bg-violet-500/8 border border-violet-500/20',
    };

    return (
        <div className={`rounded-xl overflow-hidden ${variantStyles[variant]} ${className}`}>
            {/* ── Header cliquable ── */}
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                className={`${headerBase}`}
                aria-expanded={open}
            >
                <div className="flex items-center gap-2.5">
                    {icon && (
                        <span className="text-gray-400 shrink-0">{icon}</span>
                    )}
                    <span className="text-sm font-semibold text-white">{title}</span>
                    {badge && <span className="ml-1">{badge}</span>}
                </div>
                <ChevronDown
                    className={`h-4 w-4 text-gray-400 shrink-0 transition-transform duration-300 ${
                        open ? 'rotate-180' : 'rotate-0'
                    }`}
                />
            </button>

            {/* ── Contenu animé ── */}
            <div
                className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    open ? 'max-h-[9999px] opacity-100' : 'max-h-0 opacity-0'
                }`}
            >
                <div className="border-t border-white/5 p-5">
                    {children}
                </div>
            </div>
        </div>
    );
}

export default CollapsibleSection;
