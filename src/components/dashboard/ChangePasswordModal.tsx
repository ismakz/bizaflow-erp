"use client";

import { useState } from "react";
import { changeUserPassword } from "@/lib/firebase";
import { X, Lock, Loader2, CheckCircle, AlertCircle, Eye, EyeOff } from "lucide-react";

interface ChangePasswordModalProps {
    isOpen: boolean;
    onClose: () => void;
}

export default function ChangePasswordModal({ isOpen, onClose }: ChangePasswordModalProps) {
    const [oldPassword, setOldPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);
    const [showPasswords, setShowPasswords] = useState({ old: false, new: false, confirm: false });

    if (!isOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        if (newPassword !== confirmPassword) {
            setError("Les nouveaux mots de passe ne correspondent pas");
            return;
        }

        if (newPassword.length < 6) {
            setError("Le nouveau mot de passe doit contenir au moins 6 caractères");
            return;
        }

        setLoading(true);
        try {
            await changeUserPassword(oldPassword, newPassword);
            setSuccess(true);
            // The helper already signs out the user on success
            setTimeout(() => {
                window.location.href = "/login";
            }, 3000);
        } catch (err: any) {
            setError(err.message || "Une erreur est survenue");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-[#0A192F]/80 backdrop-blur-md"
                onClick={!loading ? onClose : undefined}
            />

            {/* Modal */}
            <div className="relative w-full max-w-lg bg-[#112240] rounded-[2.5rem] border border-blue-900/30 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
                <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-[#FF8C00] to-orange-600" />

                <div className="p-8 sm:p-10">
                    <div className="flex justify-between items-start mb-8">
                        <div>
                            <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-3">
                                <Lock className="text-[#FF8C00]" size={24} />
                                Sécurité du Compte
                            </h2>
                            <p className="text-gray-400 font-medium mt-1">Changer votre mot de passe</p>
                        </div>
                        <button
                            onClick={onClose}
                            disabled={loading}
                            className="p-2 hover:bg-white/5 rounded-xl transition-all text-gray-400 hover:text-white disabled:opacity-50"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    {success ? (
                        <div className="py-10 text-center space-y-6 animate-in fade-in duration-500">
                            <div className="w-20 h-20 bg-green-500/10 rounded-full flex items-center justify-center mx-auto border border-green-500/20">
                                <CheckCircle size={40} className="text-green-500" />
                            </div>
                            <div>
                                <h3 className="text-xl font-bold text-white mb-2">Mot de passe modifié !</h3>
                                <p className="text-gray-400 text-sm">Vous allez être déconnecté pour des raisons de sécurité. Redirection vers la page de connexion...</p>
                            </div>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-6">
                            {error && (
                                <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-start gap-3 animate-in shake-1 duration-300">
                                    <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={18} />
                                    <p className="text-red-500 text-sm font-bold">{error}</p>
                                </div>
                            )}

                            <div className="space-y-4">
                                {/* Old Password */}
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Ancien mot de passe</label>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                        <input
                                            type={showPasswords.old ? "text" : "password"}
                                            value={oldPassword}
                                            onChange={(e) => setOldPassword(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl pl-12 pr-12 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                            placeholder="••••••••"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPasswords({ ...showPasswords, old: !showPasswords.old })}
                                            className="absolute right-4 top-3.5 text-gray-500 hover:text-white transition-colors"
                                        >
                                            {showPasswords.old ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>

                                {/* New Password */}
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Nouveau mot de passe</label>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                        <input
                                            type={showPasswords.new ? "text" : "password"}
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl pl-12 pr-12 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                            placeholder="Min. 6 caractères"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPasswords({ ...showPasswords, new: !showPasswords.new })}
                                            className="absolute right-4 top-3.5 text-gray-500 hover:text-white transition-colors"
                                        >
                                            {showPasswords.new ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>

                                {/* Confirm New Password */}
                                <div className="space-y-2">
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">Confirmer le nouveau mot de passe</label>
                                    <div className="relative group">
                                        <Lock className="absolute left-4 top-3.5 text-gray-500 group-focus-within:text-[#FF8C00] transition-colors" size={18} />
                                        <input
                                            type={showPasswords.confirm ? "text" : "password"}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full bg-[#0A192F] border border-blue-900/50 rounded-2xl pl-12 pr-12 py-3.5 text-white font-bold outline-none focus:border-[#FF8C00] transition-all"
                                            placeholder="Confirmez le nouveau code"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPasswords({ ...showPasswords, confirm: !showPasswords.confirm })}
                                            className="absolute right-4 top-3.5 text-gray-500 hover:text-white transition-colors"
                                        >
                                            {showPasswords.confirm ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-3 pt-4">
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-[#FF8C00] hover:bg-orange-600 text-white font-black py-4 rounded-2xl shadow-lg shadow-orange-900/20 transition-all active:scale-[0.98] flex items-center justify-center gap-3 disabled:opacity-50"
                                >
                                    {loading ? <Loader2 className="animate-spin" size={20} /> : <CheckCircle size={20} />}
                                    Appliquer le changement
                                </button>
                                <button
                                    type="button"
                                    onClick={onClose}
                                    disabled={loading}
                                    className="w-full bg-white/5 hover:bg-white/10 text-white font-bold py-4 rounded-2xl transition-all"
                                >
                                    Annuler
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
