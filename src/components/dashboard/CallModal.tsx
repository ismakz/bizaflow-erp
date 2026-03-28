"use client";

import { useEffect, useRef, useState } from "react";
import { X, Mic, MicOff, Video as VideoIcon, VideoOff, PhoneOff, RefreshCw } from "lucide-react";
import { db } from "@/lib/firebase";
import { doc, updateDoc, onSnapshot, serverTimestamp } from "firebase/firestore";

interface CallModalProps {
    call: any;
    currentUser: any;
    onClose: () => void;
}

export default function CallModal({ call, currentUser, onClose }: CallModalProps) {
    const jitsiContainerRef = useRef<HTMLDivElement>(null);
    const [jitsiApi, setJitsiApi] = useState<any>(null);
    const [isMuted, setIsMuted] = useState(false);
    const [isVideoOff, setIsVideoOff] = useState(false);
    const [status, setStatus] = useState(call.status);

    const handleHangup = async () => {
        try {
            await updateDoc(doc(db, "calls", call.id), {
                status: 'ended',
                endedAt: serverTimestamp()
            });
            if (jitsiApi) jitsiApi.dispose();
            onClose();
        } catch (err) {
            console.error("Error hanging up:", err);
            onClose();
        }
    };

    useEffect(() => {
        const callRef = doc(db, "calls", call.id);
        const unsubscribe = onSnapshot(callRef, (doc) => {
            if (doc.exists()) {
                const data = doc.data();
                setStatus(data.status);
                if (data.status === 'ended' || data.status === 'rejected') {
                    setTimeout(onClose, 2000);
                }
            }
        });

        // Load Jitsi Script
        const script = document.createElement("script");
        script.src = "https://meet.jit.si/external_api.js";
        script.async = true;
        script.onload = () => {
            if (jitsiContainerRef.current) {
                const domain = "meet.jit.si";
                const options = {
                    roomName: `Bizaflow_${call.convoId}`,
                    width: "100%",
                    height: "100%",
                    parentNode: jitsiContainerRef.current,
                    userInfo: {
                        displayName: currentUser.displayName || currentUser.email
                    },
                    configOverwrite: {
                        startWithAudioMuted: false,
                        startWithVideoMuted: call.type === 'voice',
                        prejoinPageEnabled: false,
                        resolution: 480, // SD quality for bandwidth optimization
                    },
                    interfaceConfigOverwrite: {
                        TOOLBAR_BUTTONS: [
                            'microphone', 'camera', 'closedcaptions', 'desktop', 'fullscreen',
                            'fodeviceselection', 'hangup', 'profile', 'chat', 'recording',
                            'livestreaming', 'etherpad', 'sharedvideo', 'settings', 'raisehand',
                            'videoquality', 'filmstrip', 'invite', 'feedback', 'stats', 'shortcuts',
                            'tileview', 'videobackgroundblur', 'download', 'help', 'mute-everyone',
                            'security'
                        ],
                    }
                };
                const api = new (window as any).JitsiMeetExternalAPI(domain, options);
                setJitsiApi(api);

                api.addEventListeners({
                    readyToClose: () => handleHangup(),
                    videoConferenceLeft: () => handleHangup(),
                });
            }
        };
        document.body.appendChild(script);

        return () => {
            unsubscribe();
            if (jitsiApi) jitsiApi.dispose();
            document.body.removeChild(script);
        };
    }, []);

    const toggleAudio = () => {
        if (jitsiApi) {
            jitsiApi.executeCommand('toggleAudio');
            setIsMuted(!isMuted);
        }
    };

    const toggleVideo = () => {
        if (jitsiApi) {
            jitsiApi.executeCommand('toggleVideo');
            setIsVideoOff(!isVideoOff);
        }
    };

    const flipCamera = () => {
        if (jitsiApi) {
            jitsiApi.executeCommand('toggleCameraMirror');
        }
    };

    return (
        <div className="fixed inset-0 z-[9999] bg-black/95 flex flex-col items-center justify-center animate-in fade-in duration-300">
            {/* Call Info Overlay */}
            {status === 'ringing' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black">
                    <div className="w-24 h-24 rounded-full bg-[#F59E0B]/10 flex items-center justify-center mb-6 animate-pulse border-2 border-[#F59E0B]/20">
                        <User className="w-12 h-12 text-[#F59E0B]" />
                    </div>
                    <h2 className="text-2xl font-black text-white uppercase italic tracking-widest mb-2">
                        {call.callerId === currentUser.uid ? `Appel de ${call.receiverName || 'Agent'}...` : `Appel entrant de ${call.callerName}...`}
                    </h2>
                    <p className="text-[#F59E0B] font-bold uppercase tracking-[0.3em] text-[10px] animate-bounce">
                        {status === 'ringing' ? 'Connexion en cours' : status}
                    </p>
                    
                    {call.callerId === currentUser.uid && (
                        <button 
                            onClick={handleHangup}
                            className="mt-12 w-16 h-16 rounded-full bg-red-600 flex items-center justify-center text-white hover:bg-red-700 transition-all shadow-xl shadow-red-600/20"
                        >
                            <PhoneOff className="w-8 h-8" />
                        </button>
                    )}
                </div>
            )}

            {/* Jitsi Container */}
            <div ref={jitsiContainerRef} className={`w-full h-full ${status !== 'accepted' ? 'hidden' : 'block'}`} />

            {/* Custom Controls Overlay (Alternative to Jitsi toolbar if needed) */}
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-6 px-8 py-4 bg-white/5 backdrop-blur-xl rounded-3xl border border-white/10 z-20">
                <button 
                    onClick={toggleAudio}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${isMuted ? 'bg-red-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'}`}
                >
                    {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                </button>
                
                {call.type === 'video' && (
                    <>
                        <button 
                            onClick={toggleVideo}
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all ${isVideoOff ? 'bg-red-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'}`}
                        >
                            {isVideoOff ? <VideoOff className="w-6 h-6" /> : <VideoIcon className="w-6 h-6" />}
                        </button>
                        <button 
                            onClick={flipCamera}
                            className="w-12 h-12 rounded-2xl bg-white/10 text-white flex items-center justify-center hover:bg-white/20 transition-all"
                        >
                            <RefreshCw className="w-6 h-6" />
                        </button>
                    </>
                )}

                <button 
                    onClick={handleHangup}
                    className="w-14 h-14 rounded-2xl bg-red-600 flex items-center justify-center text-white hover:bg-red-700 transition-all shadow-xl shadow-red-600/40 rotate-[135deg]"
                >
                    <PhoneOff className="w-7 h-7" />
                </button>
            </div>
        </div>
    );
}

function User({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
            <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
        </svg>
    )
}
