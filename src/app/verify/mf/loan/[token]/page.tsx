import Link from 'next/link';

export default async function VerifyMfLoanPage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    return (
        <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col items-center justify-center p-6">
            <div className="max-w-md w-full rounded-2xl border border-white/10 bg-slate-900/80 p-8 space-y-4 text-center">
                <h1 className="text-lg font-semibold text-white">Vérification dossier crédit</h1>
                <p className="text-sm text-slate-400">
                    Référence : <span className="font-mono text-violet-300 break-all">{decodeURIComponent(token)}</span>
                </p>
                <p className="text-sm text-slate-400">
                    Tableau d&apos;amortissement ou offre de crédit générée par BIZAFLOW. Pour le détail contractuel, contactez votre institution.
                </p>
                <Link href="/" className="inline-block text-sm text-violet-400 hover:text-violet-300 pt-2">
                    Retour à l&apos;accueil
                </Link>
            </div>
        </div>
    );
}
