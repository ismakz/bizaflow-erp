"use client";

import { useState, useEffect, useRef } from "react";
import { db, storage } from "@/lib/firebase";
import { 
    collection, 
    addDoc, 
    query, 
    orderBy, 
    onSnapshot, 
    serverTimestamp,
    updateDoc,
    doc,
    increment
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { Send, Check, CheckCheck, User, Mail, Paperclip, Mic, FileText, Play, ExternalLink, Phone, Video, Shield } from "lucide-react";

interface Message {
    id: string;
    senderId: string;
    receiverId: string;
    text?: string;
    type?: 'text' | 'image' | 'video' | 'audio' | 'file';
    mediaUrl?: string;
    fileName?: string;
    timestamp: any;
    status: 'sent' | 'read';
}

interface ChatWindowProps {
    convoId: string;
    currentUser: any;
    otherUser: any;
    isReadOnly?: boolean;
    ceoId?: string;
}

export default function ChatWindow({ convoId, currentUser, otherUser, isReadOnly, ceoId }: ChatWindowProps) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [inputText, setInputText] = useState("");
    const [sending, setSending] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [isRecording, setIsRecording] = useState(false);
    const [recordingTime, setRecordingTime] = useState(0);
    const recordingIntervalRef = useRef<any>(null);
    const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);

    // Fetch messages in real-time
    useEffect(() => {
        if (!convoId) return;

        const messagesRef = collection(db, "chats", convoId, "messages");
        const q = query(messagesRef, orderBy("timestamp", "asc"));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const msgs = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            } as Message));
            setMessages(msgs);
            
            // Mark unread messages as read (if I am the receiver)
            const unreadMessages = snapshot.docs.filter(doc => {
                const data = doc.data();
                return data.senderId !== currentUser.uid && data.status !== 'read';
            });

            unreadMessages.forEach(msgDoc => {
                updateDoc(doc(db, "chats", convoId, "messages", msgDoc.id), {
                    status: 'read'
                });
            });
            
            // Clear unread mark for current user in the main chat doc
            updateDoc(doc(db, "chats", convoId), {
                [`unreadCount.${currentUser.uid}`]: 0
            });
        });

        return () => unsubscribe();
    }, [convoId, currentUser.uid]);

    // Scroll to bottom when messages change
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    const handleStartCall = async (type: 'voice' | 'video') => {
        if (!convoId) return;
        try {
            await addDoc(collection(db, "calls"), {
                callerId: currentUser.uid,
                callerName: currentUser.displayName || currentUser.email?.split('@')[0] || 'Agent',
                receiverId: otherUser.uid,
                convoId,
                type,
                status: 'ringing',
                timestamp: serverTimestamp()
            });
        } catch (err) {
            console.error("Error starting call:", err);
        }
    };

    const handleSendMessage = async (e?: React.FormEvent, mediaData?: Partial<Message>) => {
        if (e) e.preventDefault();
        if (!mediaData && !inputText.trim()) return;
        if (!convoId || sending || uploading) return;

        const text = inputText.trim();
        setInputText("");
        setSending(true);

        try {
            const messagesRef = collection(db, "chats", convoId, "messages");
            const messagePayload: any = {
                senderId: currentUser.uid,
                receiverId: otherUser.uid,
                businessId: currentUser.businessId || currentUser.merchantId || '', 
                timestamp: serverTimestamp(),
                status: 'sent',
                type: mediaData?.type || 'text',
                ...mediaData
            };
            
            if (text) messagePayload.text = text;

            await addDoc(messagesRef, messagePayload);

            // Update parent chat for sorting/badges
            await updateDoc(doc(db, "chats", convoId), {
                lastMessage: mediaData?.type ? `[${mediaData.type.toUpperCase()}]` : text,
                lastTimestamp: serverTimestamp(),
                [`unreadCount.${otherUser.uid}`]: increment(1)
            });

        } catch (err) {
            console.error("Error sending message:", err);
            alert("Erreur lors de l'envoi du message.");
        } finally {
            setSending(false);
        }
    };

    const compressImage = (file: File): Promise<Blob> => {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = (event) => {
                const img = new Image();
                img.src = event.target?.result as string;
                img.onload = () => {
                    const canvas = document.createElement('canvas');
                    const MAX_WIDTH = 1200;
                    const MAX_HEIGHT = 1200;
                    let width = img.width;
                    let height = img.height;

                    if (width > height) {
                        if (width > MAX_WIDTH) {
                            height *= MAX_WIDTH / width;
                            width = MAX_WIDTH;
                        }
                    } else {
                        if (height > MAX_HEIGHT) {
                            width *= MAX_HEIGHT / height;
                            height = MAX_HEIGHT;
                        }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0, width, height);
                    canvas.toBlob((blob) => {
                        resolve(blob || file);
                    }, 'image/jpeg', 0.7);
                };
            };
        });
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !convoId) return;

        // 10MB limit
        if (file.size > 10 * 1024 * 1024) {
            alert("Fichier trop volumineux. La limite est de 10Mo.");
            return;
        }

        setUploading(true);
        try {
            let fileToUpload: File | Blob = file;
            if (file.type.startsWith('image/')) {
                fileToUpload = await compressImage(file);
            }

            const fileExt = file.name.split('.').pop();
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
            const storageRef = ref(storage, `chat_media/${convoId}/${fileName}`);
            
            const metadata = { contentType: fileToUpload.type };
            const uploadSnapshot = await uploadBytes(storageRef, fileToUpload, metadata);
            const downloadURL = await getDownloadURL(uploadSnapshot.ref);

            let type: Message['type'] = 'file';
            if (file.type.startsWith('image/')) type = 'image';
            else if (file.type.startsWith('video/')) type = 'video';
            else if (file.type.startsWith('audio/')) type = 'audio';

            await handleSendMessage(undefined, {
                type,
                mediaUrl: downloadURL,
                fileName: file.name
            });

        } catch (err) {
            console.error("Upload error:", err);
            alert("Erreur lors de l'upload du fichier.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mediaRecorder = new MediaRecorder(stream);
            mediaRecorderRef.current = mediaRecorder;
            chunksRef.current = [];

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) chunksRef.current.push(e.data);
            };

            mediaRecorder.onstop = async () => {
                const audioBlob = new Blob(chunksRef.current, { type: 'audio/webm' });
                await uploadAudio(audioBlob);
                stream.getTracks().forEach(track => track.stop());
                if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
                setRecordingTime(0);
                setIsRecording(false);
            };

            mediaRecorder.start();
            setIsRecording(true);
            setRecordingTime(0);
            recordingIntervalRef.current = setInterval(() => {
                setRecordingTime(prev => prev + 1);
            }, 1000);

        } catch (err) {
            console.error("Microphone error:", err);
            alert("Impossible d'accéder au micro.");
        }
    };

    const formatTime = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && isRecording) {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
            if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
        }
    };

    const toggleRecording = () => {
        if (isRecording) {
            stopRecording();
        } else {
            startRecording();
        }
    };

    const uploadAudio = async (blob: Blob) => {
        setUploading(true);
        try {
            const fileName = `${Date.now()}_voice.webm`;
            const storageRef = ref(storage, `chat_media/${convoId}/${fileName}`);
            const uploadSnapshot = await uploadBytes(storageRef, blob, { contentType: 'audio/webm' });
            const downloadURL = await getDownloadURL(uploadSnapshot.ref);

            await handleSendMessage(undefined, {
                type: 'audio',
                mediaUrl: downloadURL,
                fileName: 'Message vocal'
            });
        } catch (err) {
            console.error("Audio upload error:", err);
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="flex flex-col h-full bg-[#050505] overflow-hidden">
            {/* Chat Header */}
            <div className="p-4 bg-[#0A0A0A] border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/10 flex items-center justify-center text-[#F59E0B] font-black border border-[#F59E0B]/20">
                        {otherUser.name?.charAt(0) || <User className="w-5 h-5" />}
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="text-sm font-black text-white uppercase italic">{otherUser.name}</h3>
                            {otherUser.country && (
                                <span className="text-xs" title={otherUser.country}>
                                    {(() => {
                                        const flags: Record<string, string> = {
                                            "RDC": "🇨🇩",
                                            "RWANDA": "🇷🇼",
                                            "BURUNDI": "🇧🇮",
                                            "KENYA": "🇰🇪",
                                            "OUGANDA": "🇺🇬"
                                        };
                                        return flags[otherUser.country.toUpperCase()] || "🌍";
                                    })()}
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]"></div>
                            <span className="text-[9px] text-gray-500 font-bold uppercase tracking-widest">
                                {otherUser.city || 'BIZAFLOW'} • En ligne
                            </span>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button 
                        onClick={() => !isReadOnly && handleStartCall('voice')}
                        disabled={isReadOnly}
                        className="w-10 h-10 flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/5 rounded-xl transition-all disabled:opacity-20"
                        title="Appel vocal"
                    >
                        <Phone className="w-5 h-5" />
                    </button>
                    <button 
                        onClick={() => !isReadOnly && handleStartCall('video')}
                        disabled={isReadOnly}
                        className="w-10 h-10 flex items-center justify-center text-[#F59E0B] hover:bg-[#F59E0B]/10 rounded-xl transition-all disabled:opacity-20"
                        title="Appel vidéo"
                    >
                        <Video className="w-5 h-5" />
                    </button>
                </div>
            </div>

            {/* Messages Area */}
            <div 
                ref={scrollRef}
                className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar"
                style={{ scrollBehavior: 'smooth' }}
            >
                {messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center opacity-10 pointer-events-none">
                        <Mail className="w-16 h-16 mb-2" />
                        <p className="text-xs uppercase tracking-[0.4em] font-black italic">Commencez la discussion</p>
                    </div>
                ) : (
                    messages.map((msg) => {
                        const isMe = msg.senderId === currentUser.uid;
                        return (
                            <div 
                                key={msg.id}
                                className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                            >
                                <div className={`max-w-[75%] flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                                    <div 
                                        className={`rounded-2xl text-[13px] leading-relaxed shadow-lg overflow-hidden relative ${
                                            isMe 
                                            ? 'bg-[#F59E0B] text-black font-semibold rounded-tr-none' 
                                            : msg.senderId === ceoId || otherUser.role === 'CEO' || otherUser.role === 'ceo'
                                            ? 'bg-[#C5A02E] text-white border-2 border-[#FFD700] rounded-tl-none shadow-[0_0_20px_rgba(197,160,46,0.3)]'
                                            : 'bg-[#1A1A1A] text-white rounded-tl-none border border-white/5'
                                        } ${msg.type === 'text' || !msg.type ? 'px-4 py-2.5' : ''}`}
                                    >
                                        {(msg.senderId === ceoId || (!isMe && (otherUser.role === 'CEO' || otherUser.role === 'ceo'))) && (
                                            <div className="flex items-center gap-1 mb-1">
                                                <Shield className="w-3 h-3 text-[#FFD700] fill-[#FFD700]" />
                                                <span className="text-[8px] font-black tracking-[0.2em] text-[#FFD700] uppercase">Instruction Officielle</span>
                                            </div>
                                        )}
                                        {(msg.type === 'text' || !msg.type) && msg.text}
                                        
                                        {msg.type === 'image' && (
                                            <div className="relative group cursor-pointer aspect-square w-full max-w-[280px]" onClick={() => window.open(msg.mediaUrl, '_blank')}>
                                                <img 
                                                    src={msg.mediaUrl} 
                                                    alt="Image" 
                                                    className="w-full h-full object-cover rounded-xl"
                                                />
                                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                                                    <ExternalLink className="text-white w-6 h-6" />
                                                </div>
                                            </div>
                                        )}

                                        {msg.type === 'video' && (
                                            <div className="w-full max-w-sm rounded-lg overflow-hidden bg-black">
                                                <video src={msg.mediaUrl} controls className="w-full h-auto" />
                                            </div>
                                        )}

                                        {msg.type === 'audio' && (
                                            <div className="p-3 flex items-center gap-3 min-w-[200px]">
                                                <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isMe ? 'bg-black/20' : 'bg-[#F59E0B]'}`}>
                                                    <Mic className={`w-4 h-4 ${isMe ? 'text-black' : 'text-black'}`} />
                                                </div>
                                                <audio src={msg.mediaUrl} controls className="h-8 w-full filter invert brightness-100 opacity-80" />
                                            </div>
                                        )}

                                        {msg.type === 'file' && (
                                            <a 
                                                href={msg.mediaUrl} 
                                                target="_blank" 
                                                rel="noopener noreferrer"
                                                className={`flex items-center gap-3 p-3 hover:bg-white/5 transition-all w-full min-w-[200px] ${isMe ? 'text-black' : 'text-white'}`}
                                            >
                                                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${msg.fileName?.toLowerCase().endsWith('.pdf') ? 'bg-red-500/20 text-red-500' : 'bg-white/10'}`}>
                                                    <FileText className="w-5 h-5" />
                                                </div>
                                                <div className="flex-1 overflow-hidden">
                                                    <p className="text-[11px] font-black uppercase truncate">{msg.fileName || 'Document'}</p>
                                                    <p className="text-[8px] opacity-60 font-bold uppercase tracking-widest">
                                                        {msg.fileName?.toLowerCase().endsWith('.pdf') ? 'Fichier PDF' : 'Document'} • Cliquer pour ouvrir
                                                    </p>
                                                </div>
                                                <ExternalLink className="w-4 h-4 opacity-40" />
                                            </a>
                                        )}
                                        
                                        {msg.text && msg.type !== 'text' && (
                                            <div className="px-4 py-2 border-t border-black/5 text-[12px]">
                                                {msg.text}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1.5 mt-1 opacity-40">
                                        <span className="text-[9px] font-black uppercase">
                                            {msg.timestamp?.toDate ? msg.timestamp.toDate().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '--:--'}
                                        </span>
                                        {isMe && (
                                            msg.status === 'read' 
                                            ? <CheckCheck className="w-3 h-3 text-blue-400" />
                                            : <Check className="w-3 h-3" />
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Input Area or Read-Only Notice */}
            {isReadOnly ? (
                <div className="p-4 bg-[#111] border-t border-white/5 flex items-center justify-center gap-3 text-purple-400 font-bold uppercase tracking-widest text-[10px]">
                    <Shield className="w-4 h-4" />
                    Mode Supervision (Lecture Seule)
                </div>
            ) : (
                <form 
                    onSubmit={(e) => handleSendMessage(e)}
                    className="p-4 bg-[#0A0A0A] border-t border-white/5 flex items-center gap-2"
                >
                    <input 
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileUpload}
                        className="hidden"
                        accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx"
                    />
                    
                    <button 
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading || isRecording}
                        className="w-10 h-10 flex items-center justify-center text-gray-500 hover:text-white hover:bg-white/5 rounded-xl transition-all"
                    >
                        <Paperclip className={`w-5 h-5 ${uploading ? 'animate-pulse text-[#F59E0B]' : ''}`} />
                    </button>
    
                    <div className="flex-1 relative">
                        <input 
                            type="text"
                            placeholder={isRecording ? `Enregistrement... ${formatTime(recordingTime)}` : "Tapez votre message ici..."}
                            value={inputText}
                            onChange={(e) => setInputText(e.target.value)}
                            disabled={isRecording}
                            className={`w-full bg-[#121212] border border-white/10 rounded-2xl px-5 py-3 text-sm text-white focus:outline-none focus:border-[#F59E0B]/40 transition-all placeholder:text-gray-600 shadow-inner ${isRecording ? 'opacity-70 font-bold text-red-500' : ''}`}
                        />
                        {isRecording && (
                            <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                                <span className="text-[10px] font-black text-red-500">{formatTime(recordingTime)}</span>
                            </div>
                        )}
                    </div>
    
                    <div className="flex items-center gap-1">
                        <button 
                            type="button"
                            onMouseDown={(e) => { e.preventDefault(); startRecording(); }}
                            onMouseUp={(e) => { e.preventDefault(); stopRecording(); }}
                            onMouseLeave={(e) => { e.preventDefault(); stopRecording(); }}
                            onTouchStart={(e) => { e.preventDefault(); startRecording(); }}
                            onTouchEnd={(e) => { e.preventDefault(); stopRecording(); }}
                            onClick={(e) => { e.preventDefault(); toggleRecording(); }}
                            disabled={uploading}
                            title="Maintenir pour enregistrer ou cliquer pour basculer"
                            className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all ${isRecording ? 'bg-red-500 text-white animate-pulse' : 'text-gray-500 hover:text-white hover:bg-white/5'}`}
                        >
                            <Mic className="w-5 h-5" />
                        </button>
    
                        <button 
                            type="submit"
                            disabled={(!inputText.trim() && !audioBlob) || sending || uploading || isRecording}
                            className="w-10 h-10 flex items-center justify-center bg-[#F59E0B] text-black rounded-xl hover:bg-[#D97706] disabled:opacity-30 disabled:grayscale transition-all active:scale-95 shadow-xl shadow-[#F59E0B]/10"
                        >
                            <Send className="w-4 h-4 fill-current" />
                        </button>
                    </div>
                </form>
            )}

            <style jsx>{`
                .custom-scrollbar::-webkit-scrollbar {
                    width: 4px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: #222;
                    border-radius: 10px;
                }
            `}</style>
        </div>
    );
}
