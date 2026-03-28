'use client';

import { useEffect, useState } from 'react';
import { getDownloadURL, ref } from 'firebase/storage';
import { useTranslation } from '@/lib/i18n-context';
import { storage } from '@/lib/firebase';
import { subscribeEmployeeDocuments } from '@/lib/employee-my-space';
import type { EmployeeDocumentMeta } from '@/lib/hr-types';
import { FileDown, FolderOpen } from 'lucide-react';

export function MyDocuments({
    companyId,
    employeeId,
    onError,
}: {
    companyId: string;
    employeeId: string;
    onError?: (msg: string) => void;
}) {
    const { t } = useTranslation();
    const [docs, setDocs] = useState<EmployeeDocumentMeta[]>([]);

    useEffect(() => {
        const u = subscribeEmployeeDocuments(companyId, employeeId, setDocs, (e) => onError?.(e.message));
        return () => u();
    }, [companyId, employeeId, onError]);

    const openDoc = async (d: EmployeeDocumentMeta) => {
        if (d.downloadUrl) {
            window.open(d.downloadUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        if (!d.storagePath || !storage) {
            onError?.(t('my_space_doc_no_url'));
            return;
        }
        try {
            const url = await getDownloadURL(ref(storage, d.storagePath));
            window.open(url, '_blank', 'noopener,noreferrer');
        } catch (e: unknown) {
            onError?.(e instanceof Error ? e.message : String(e));
        }
    };

    const kindLabel = (k?: string) => {
        if (k === 'contract') return t('my_space_doc_contract');
        if (k === 'rules') return t('my_space_doc_rules');
        return t('my_space_doc_other');
    };

    return (
        <section className="rounded-2xl border border-white/10 p-5 bg-[#0f172a]/50 space-y-3">
            <h2 className="font-bold text-white flex items-center gap-2">
                <FolderOpen className="h-5 w-5 text-cyan-400" />
                {t('my_space_documents_title')}
            </h2>
            {docs.length === 0 ? (
                <p className="text-sm text-gray-500">{t('my_space_documents_empty')}</p>
            ) : (
                <ul className="space-y-2">
                    {docs.map((d) => (
                        <li
                            key={d.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 px-3 py-2"
                        >
                            <div>
                                <p className="text-white text-sm font-medium">{d.label}</p>
                                <p className="text-[11px] text-gray-500">{kindLabel(d.kind)}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => void openDoc(d)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-cyan-400 hover:text-cyan-300"
                            >
                                <FileDown className="h-4 w-4" />
                                PDF
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
