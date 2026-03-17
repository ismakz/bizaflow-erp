"use client";

import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, orderBy, limit, doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { Phone, Video, X, Check } from "lucide-react";
import CallModal from "./CallModal";

export default function CallListener({ currentUser }: { currentUser: any }) {
    const [incomingCall, setIncomingCall] = useState<any>(null);
    const [activeCall, setActiveCall] = useState<any>(null);
    const [ringtone, setRingtone] = useState<HTMLAudioElement | null>(null);
    const [newMessageAlert, setNewMessageAlert] = useState<{ show: boolean, senderId: string, text: string } | null>(null);

    useEffect(() => {
        if (!currentUser?.uid) return;

        // Listen for incoming calls
        const q = query(
            collection(db, "calls"),
            where("receiverId", "==", currentUser.uid),
            where("status", "==", "ringing"),
            orderBy("timestamp", "desc"),
            limit(1)
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added") {
                    const data = change.doc.data();
                    const callData = { id: change.doc.id, ...data } as any;
                    setIncomingCall(callData);
                    playRingtone();
                }
            });
        });

        // Listen for calls I initiated (outgoing) to show the modal
        const qOutgoing = query(
            collection(db, "calls"),
            where("callerId", "==", currentUser.uid),
            where("status", "in", ["ringing", "accepted"]),
            orderBy("timestamp", "desc"),
            limit(1)
        );

        const unsubscribeOutgoing = onSnapshot(qOutgoing, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "added" || change.type === "modified") {
                    const data = change.doc.data();
                    const callData = { id: change.doc.id, ...data } as any;
                    if (callData.status === "ringing" || callData.status === "accepted") {
                        if (!activeCall) setActiveCall(callData);
                    }
                }
            });
        });

        // Listen for incoming messages (new feature for SAV/Chat notifications)
        const qMessages = query(
            collection(db, "chats"),
            where("participantIds", "array-contains", currentUser.uid)
        );

        const unsubscribeMessages = onSnapshot(qMessages, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
                if (change.type === "modified" || change.type === "added") {
                    const data = change.doc.data();
                    const unreadCount = data.unreadCount?.[currentUser.uid] || 0;
                    
                    if (unreadCount > 0) {
                        // Play a notification sound
                        const msgAudio = new Audio("https://assets.mixkit.co/active_storage/sfx/2354/2354-preview.mp3");
                        msgAudio.play().catch(e => console.error("Error playing message audio:", e));
                        
                        // Show a temporary visual notification
                        setNewMessageAlert({
                            show: true,
                            senderId: Object.keys(data.participants).find(id => id !== currentUser.uid) || "Utilisateur",
                            text: data.lastMessage || "Nouveau message reçu"
                        });
                        
                        // Hide after 5 seconds
                        setTimeout(() => {
                            setNewMessageAlert(null);
                        }, 5000);
                    }
                }
            });
        });

        return () => {
            unsubscribe();
            unsubscribeOutgoing();
            unsubscribeMessages();
            stopRingtone();
        };
    }, [currentUser?.uid]);

    const playRingtone = () => {
        const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3");
        audio.loop = true;
        audio.play().catch(e => console.error("Error playing audio:", e));
        setRingtone(audio);
    };

    const stopRingtone = () => {
        if (ringtone) {
            ringtone.pause();
            ringtone.currentTime = 0;
            setRingtone(null);
        }
    };

    const handleAccept = async () => {
        if (!incomingCall) return;
        stopRingtone();
        try {
            await updateDoc(doc(db, "calls", incomingCall.id), {
                status: 'accepted',
                acceptedAt: serverTimestamp()
            });
            setActiveCall(incomingCall);
            setIncomingCall(null);
        } catch (err) {
            console.error("Error accepting call:", err);
        }
    };

    const handleReject = async () => {
        if (!incomingCall) return;
        stopRingtone();
        try {
            await updateDoc(doc(db, "calls", incomingCall.id), {
                status: 'rejected',
                endedAt: serverTimestamp()
            });
            setIncomingCall(null);
        } catch (err) {
            console.error("Error rejecting call:", err);
            setIncomingCall(null);
        }
    };

    if (!incomingCall && !activeCall) return null;

    return (
        <>
            {/* Incoming Call Notification */}
            {incomingCall && (
                <div className="fixed top-6 right-6 z-[10000] w-80 bg-[#1A1A1A]/95 backdrop-blur-2xl border border-white/10 rounded-3xl shadow-2xl p-4 animate-in slide-in-from-right duration-500">
                    <div className="flex items-center gap-4 mb-4">
                        <div className="w-12 h-12 rounded-2xl bg-[#F59E0B]/10 flex items-center justify-center border border-[#F59E0B]/20 animate-pulse">
                            {incomingCall.type === 'video' ? <Video className="w-6 h-6 text-[#F59E0B]" /> : <Phone className="w-6 h-6 text-[#F59E0B]" />}
                        </div>
                        <div>
                            <p className="text-[10px] font-black text-[#F59E0B] uppercase tracking-[0.2em] mb-0.5">Appel Entrant</p>
                            <h3 className="text-sm font-black text-white uppercase italic">{incomingCall.callerName}</h3>
                        </div>
                    </div>
                    
                    <div className="flex gap-2">
                        <button 
                            onClick={handleReject}
                            className="flex-1 py-3 rounded-2xl bg-red-600/10 text-red-500 hover:bg-red-600 hover:text-white transition-all font-black text-[10px] uppercase tracking-widest border border-red-500/20"
                        >
                            Refuser
                        </button>
                        <button 
                            onClick={handleAccept}
                            className="flex-1 py-3 rounded-2xl bg-green-600 text-white hover:bg-green-700 transition-all font-black text-[10px] uppercase tracking-widest shadow-lg shadow-green-600/20"
                        >
                            Accepter
                        </button>
                    </div>
                </div>
            )}

            {/* Active Call Modal */}
            {activeCall && (
                <CallModal 
                    call={activeCall} 
                    currentUser={currentUser} 
                    onClose={() => setActiveCall(null)} 
                />
            )}

            {/* New Message Notification */}
            {newMessageAlert?.show && (
                <div className="fixed bottom-6 left-6 z-[10000] w-72 bg-[#1A1A1A]/95 backdrop-blur-2xl border border-[#F59E0B]/30 rounded-2xl shadow-[0_0_30px_rgba(245,158,11,0.2)] p-4 animate-in slide-in-from-left duration-500">
                    <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/10 flex items-center justify-center border border-[#F59E0B]/20 shrink-0">
                            <span className="text-[#F59E0B] font-black">{newMessageAlert.senderId}</span>
                        </div>
                        <div className="flex-1 overflow-hidden">
                            <p className="text-[10px] font-black text-[#F59E0B] uppercase tracking-[0.2em] mb-0.5">Nouveau Message</p>
                            <p className="text-xs text-gray-300 truncate">{newMessageAlert.text}</p>
                        </div>
                        <button 
                            onClick={() => setNewMessageAlert(null)}
                            className="text-gray-500 hover:text-white transition-colors"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
