"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { 
    collection, 
    query, 
    where, 
    onSnapshot, 
    orderBy,
    doc,
    getDoc
} from "firebase/firestore";
import { MessageSquare, User } from "lucide-react";
import ChatWindow from "@/components/dashboard/ChatWindow";

export default function MessagesPage() {
    const { profile: user } = useAuth();
    const [chat, setChat] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!user || user.role?.toLowerCase() !== 'agent') return;

        // Agents only see their chat with the CEO
        const chatsRef = collection(db, "chats");
        const q = query(
            chatsRef, 
            where("participantIds", "array-contains", user.uid),
            orderBy("lastTimestamp", "desc")
        );

        const unsubscribe = onSnapshot(q, (snapshot) => {
            if (!snapshot.empty) {
                const chatDoc = snapshot.docs[0];
                const chatData = chatDoc.data();
                const otherId = chatData.participantIds.find((id: string) => id !== user.uid);
                setChat({
                    id: chatDoc.id,
                    ...chatData,
                    otherUser: {
                        uid: otherId,
                        ...chatData.participants[otherId]
                    }
                });
            }
            setLoading(false);
        });

        return () => unsubscribe();
    }, [user]);

    if (!user) return null;

    return (
        <div className="h-[calc(100vh-100px)] flex flex-col bg-[#050505] border border-white/5 rounded-3xl overflow-hidden shadow-2xl max-w-4xl mx-auto w-full">
            {loading ? (
                <div className="flex-1 flex items-center justify-center">
                    <div className="w-12 h-12 border-4 border-[#F59E0B]/20 border-t-[#F59E0B] rounded-full animate-spin"></div>
                </div>
            ) : chat ? (
                <ChatWindow 
                    convoId={chat.id}
                    currentUser={user}
                    otherUser={chat.otherUser}
                />
            ) : (
                <div className="flex-1 flex flex-col items-center justify-center opacity-20 text-center p-8">
                    <MessageSquare className="w-16 h-16 mb-4" />
                    <h3 className="text-xl font-black uppercase italic tracking-widest">Aucun message</h3>
                    <p className="text-xs font-bold tracking-[0.1em] mt-2 max-w-xs">
                        Le CEO BIZAFLOW doit initier une conversation avec vous pour que vous puissiez voir cet onglet.
                    </p>
                </div>
            )}
        </div>
    );
}
