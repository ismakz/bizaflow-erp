import React from 'react';
import { Calendar, School, CreditCard } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function SchoolWaitingPage() {
    const { profile } = useAuth();
    
    return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-[#0A192F] relative overflow-hidden">
            {/* Background elements */}
            <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-blue-500/10 rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
            <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-[#FF8C00]/5 rounded-full blur-[100px] translate-y-1/2 -translate-x-1/2 pointer-events-none"></div>
            
            <div className="max-w-md w-full bg-[#112240] rounded-[2.5rem] p-8 border border-blue-500/20 text-center relative z-10 shadow-2xl">
                <div className="w-24 h-24 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-6 shadow-[0_0_30px_rgba(59,130,246,0.2)]">
                    <School className="text-blue-400" size={48} />
                </div>
                
                <h1 className="text-2xl font-black text-white mb-2 uppercase tracking-tighter">Accès Bloqué</h1>
                <p className="text-gray-400 mb-8 font-medium italic">L'abonnement annuel ou mensuel de votre établissement n'est pas actif.</p>
                
                <div className="bg-[#0A192F]/50 rounded-2xl p-6 mb-8 border border-blue-900/30">
                    <div className="flex items-center justify-center gap-2 mb-4">
                        <Calendar className="text-[#FF8C00]" size={20} />
                        <span className="font-black text-white uppercase tracking-widest text-sm">Frais de Service</span>
                    </div>
                    <div className="text-4xl font-black text-[#FF8C00] tracking-tighter mb-1">
                        50  <span className="text-lg text-gray-400">/ mois</span>
                    </div>
                    <p className="text-[10px] text-gray-500 font-bold uppercase tracking-widest mt-3">Ou l'équivalent annuel</p>
                </div>
                
                <p className="text-xs text-blue-300/60 font-medium mb-8">
                    Veuillez contacter le service commercial BIZAFLOW ou votre agent pour régulariser votre compte et débloquer les modules pour vos enseignants, surveillants et la direction.
                </p>
                
                <button 
                    onClick={() => window.location.href = '/dashboard/subscription'}
                    className="w-full py-4 px-6 bg-[#FF8C00] hover:bg-[#E67E00] text-white rounded-2xl font-black transition-all shadow-lg shadow-orange-500/20 active:scale-95 flex items-center justify-center gap-3 uppercase tracking-widest text-sm"
                >
                    <CreditCard size={18} />
                    Régulariser Maintenant
                </button>
            </div>
        </div>
    );
}
