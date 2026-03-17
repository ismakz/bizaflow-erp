"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { db } from "@/lib/firebase";
import { 
    collection, 
    query, 
    where, 
    getDocs, 
    setDoc, 
    doc, 
    serverTimestamp,
    onSnapshot,
    orderBy,
    limit
} from "firebase/firestore";
import { MessageCircle, Search, User, MoreVertical, Settings, ChevronDown, ChevronRight, MapPin, Globe, Shield, Eye } from "lucide-react";
import ChatWindow from "@/components/dashboard/ChatWindow";

const getCountryFlag = (country: string) => {
    const flags: Record<string, string> = {
        "RDC": "🇨🇩",
        "RWANDA": "🇷🇼",
        "BURUNDI": "🇧🇮",
        "KENYA": "🇰🇪",
        "OUGANDA": "🇺🇬"
    };
    return flags[country?.toUpperCase()] || "🌍";
};

export default function CommunicationsPage() {
    const { profile } = useAuth();
    const [agents, setAgents] = useState<any[]>([]);
    const [selectedAgent, setSelectedAgent] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [activeChats, setActiveChats] = useState<Record<string, any>>({});

    const [expandedCountries, setExpandedCountries] = useState<Record<string, boolean>>({});
    const [expandedCities, setExpandedCities] = useState<Record<string, boolean>>({});

    useEffect(() => {
        if (!profile) return;

        const role = profile.role?.toLowerCase();
        const isCEO = role === 'ceo' || role === 'admin' || profile.email === 'ton-email@exemple.com';

        // Fetch contacts
        const fetchContacts = async () => {
            const usersRef = collection(db, "users");
            let fetchedContacts: any[] = [];
            
            // Base query for CEO: See all agents and directors
            if (isCEO) {
                const q = query(usersRef, where("role", "in", ["agent", "director"]));
                const snapshot = await getDocs(q);
                fetchedContacts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            } 
            // Merchant: See their direct agent + City Support (SAV)
            else if (role === 'merchant') {
                const agentId = profile.agentId || profile.recruitedBy;
                
                // 1. Fetch direct agent
                if (agentId) {
                    const agentSnap = await getDocs(query(usersRef, where("uid", "==", agentId)));
                    fetchedContacts = agentSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                }

                // 2. Add SAV BIZAFLOW (Support account preferred, fallback to Director)
                const supportQuery = query(usersRef, 
                    where("role", "==", "support"),
                    where("city", "==", profile.city || "")
                );
                const supportSnap = await getDocs(supportQuery);
                
                let savContact: any = null;
                if (!supportSnap.empty) {
                    savContact = { id: supportSnap.docs[0].id, ...supportSnap.docs[0].data(), isSAV: true, displayName: `SAV BIZAFLOW - ${profile.city}` };
                } else {
                    // Fallback to Director
                    const directorQuery = query(usersRef, 
                        where("role", "==", "director"),
                        where("city", "==", profile.city || "")
                    );
                    const directorSnap = await getDocs(directorQuery);
                    if (!directorSnap.empty) {
                        savContact = { id: directorSnap.docs[0].id, ...directorSnap.docs[0].data(), isSAV: true, displayName: `SAV BIZAFLOW - ${profile.city}` };
                    }
                }
                
                if (savContact) {
                    fetchedContacts.push(savContact);
                }
            }
            // Agent / Director: See contacts for their city + CEO
            else {
                if (role === 'director') {
                    // Directors see their agents
                    const qAgents = query(usersRef, 
                        where("role", "==", "agent"),
                        where("city", "==", profile.city || "")
                    );
                    const agentsSnap = await getDocs(qAgents);
                    const cityAgents = agentsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
                    
                    // Supervision: CEO to Agents chats (Special Flag)
                    const ceoQuery = query(usersRef, where("role", "==", "CEO"), limit(1));
                    const ceoSnap = await getDocs(ceoQuery);
                    const ceo = ceoSnap.docs[0]?.data();

                    const supervisedAgents = cityAgents.map((a: any) => ({
                        ...a,
                        isSupervision: true,
                        supervisedBy: profile.uid,
                        ceoId: ceo?.uid,
                        displayName: `Supervision: ${a.name} (💬 CEO)`
                    }));

                    fetchedContacts = [...cityAgents, ...supervisedAgents];

                    // Instructions CEO (Direct chat with CEO)
                    if (ceo) {
                        fetchedContacts.push({
                            ...ceo,
                            id: ceo.uid,
                            isCEOInstruction: true,
                            displayName: "📢 INSTRUCTIONS CEO"
                        });
                    }

                    // Also see support accounts in their city
                    const supportQuery = query(usersRef, 
                        where("role", "==", "support"),
                        where("city", "==", profile.city || "")
                    );
                    const supportSnap = await getDocs(supportQuery);
                    const supportStaff = supportSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                    fetchedContacts = [...fetchedContacts, ...supportStaff];
                } else {
                    // Agents and Support see directors and support
                    const q = query(usersRef, 
                        where("role", "in", ["director", "support"]),
                        where("city", "==", profile.city || "")
                    );
                    const snapshot = await getDocs(q);
                    fetchedContacts = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                    // Agents and Support also see CEO
                    const ceoQuery = query(usersRef, where("role", "==", "CEO"));
                    const ceoSnap = await getDocs(ceoQuery);
                    const ceos = ceoSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                    fetchedContacts = [...fetchedContacts, ...ceos];

                    // Agents see merchants they recruited
                    if (role === 'agent') {
                        const merchantQuery = query(usersRef, 
                            where("role", "==", "merchant"),
                            where("agentId", "==", profile.uid)
                        );
                        const merchantSnap = await getDocs(merchantQuery);
                        const merchants = merchantSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                        fetchedContacts = [...fetchedContacts, ...merchants];
                    }

                    // Support sees ALL merchants in their city
                    if (role === 'support') {
                        const allMerchantsQuery = query(usersRef, 
                            where("role", "==", "merchant"),
                            where("city", "==", profile.city || "")
                        );
                        const merchantSnap = await getDocs(allMerchantsQuery);
                        const merchants = merchantSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                        fetchedContacts = [...fetchedContacts, ...merchants];
                    }
                }
            }

            setAgents(fetchedContacts);
            setLoading(false);

            // Auto-expand current region
            if (profile.country) setExpandedCountries({ [profile.country]: true });
            if (profile.city) setExpandedCities({ [profile.city]: true });
        };

        // Fetch active chats for badges
        const chatsRef = collection(db, "chats");
        const qChats = query(chatsRef, where("participantIds", "array-contains", profile.uid));
        
        const unsubscribe = onSnapshot(qChats, (snapshot) => {
            const chats: Record<string, any> = {};
            snapshot.docs.forEach(doc => {
                const data = doc.data();
                const otherId = data.participantIds.find((id: string) => id !== profile.uid);
                chats[otherId] = data;
            });
            setActiveChats(chats);
        });

        fetchContacts();
        return () => unsubscribe();
    }, [profile]);

    const startOrOpenChat = async (agent: any) => {
        if (!profile) return;
        
        let participantId = agent.uid;
        let isReadOnly = false;

        // Special case for Supervision: Open chat between CEO and Agent
        if (agent.isSupervision && agent.ceoId) {
            participantId = agent.uid; // The "other" user is still the agent
            isReadOnly = true; 
            const chatId = [agent.ceoId, agent.uid].sort().join("_");
            setSelectedAgent({ ...agent, chatId, isReadOnly });
            return;
        }

        const chatId = [profile.uid, participantId].sort().join("_");
        const chatRef = doc(db, "chats", chatId);
        
        await setDoc(chatRef, {
            id: chatId,
            participantIds: [profile.uid, participantId],
            roles: [profile.role, agent.role],
            cities: [profile.city || '', agent.city || ''],
            participants: {
                [profile.uid]: { name: profile.name, role: profile.role },
                [participantId]: { name: agent.name, role: agent.role }
            },
            lastTimestamp: serverTimestamp()
        }, { merge: true });

        setSelectedAgent({ ...agent, isReadOnly });
    };

    const filteredAgents = agents.filter(a => 
        a.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.city?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    const isCEO = profile?.role?.toUpperCase() === 'CEO' || 
                  profile?.role?.toLowerCase() === 'admin' || 
                  profile?.email === 'ton-email@exemple.com';

    if (!profile) return null;

    // Grouping logic
    const groupedContacts: Record<string, Record<string, any[]>> = {};
    filteredAgents.forEach(contact => {
        const role = contact.role?.toLowerCase();
        
        // Default grouping
        let country = contact.country || 'BIZAFLOW';
        let city = contact.city || 'BIZAFLOW';

        if (role === 'ceo' || contact.role === 'CEO') {
            if (contact.isCEOInstruction) {
                country = 'CE QU\'IL FAUT SAVOIR';
                city = 'Directives CEO';
            } else if (profile.role === 'director') {
                country = '🔴 DIRECTION GÉNÉRALE (CEO)';
                city = 'CEO BIZAFLOW';
            } else {
                country = 'BIZAFLOW GLOBAL';
                city = 'Direction Générale';
            }
        } else if (contact.isSupervision) {
            country = 'SUPERVISION ACTIVE';
            city = 'Messages CEO -> Agents';
        } else if (profile.role === 'agent' && role === 'merchant') {
            country = profile.country || 'BIZAFLOW';
            city = 'Mes Commerçants';
        } else if (contact.isSAV) {
            country = 'SUPPORT CLIENT';
            city = contact.city || 'LOCAL';
        }

        if (!groupedContacts[country]) groupedContacts[country] = {};
        if (!groupedContacts[country][city]) groupedContacts[country][city] = [];
        
        groupedContacts[country][city].push(contact);
    });

    // Global sorting of countries: CEO priority first
    const sortedCountries = Object.keys(groupedContacts).sort((a, b) => {
        if (a.includes('DIRECTION GÉNÉRALE')) return -1;
        if (b.includes('DIRECTION GÉNÉRALE')) return 1;
        if (a === 'BIZAFLOW GLOBAL') return -1;
        if (b === 'BIZAFLOW GLOBAL') return 1;
        return a.localeCompare(b);
    });

    // Sub-sorting within city: Director first
    Object.keys(groupedContacts).forEach(country => {
        Object.keys(groupedContacts[country]).forEach(city => {
            groupedContacts[country][city].sort((a, b) => {
                const roleA = a.role?.toLowerCase();
                const roleB = b.role?.toLowerCase();
                if (roleA === 'ceo' || roleA === 'admin') return -1;
                if (roleB === 'ceo' || roleB === 'admin') return 1;
                if (roleA === 'director' && roleB === 'agent') return -1;
                if (roleA === 'agent' && roleB === 'director') return 1;
                return 0;
            });
        });
    });

    const toggleCountry = (country: string) => {
        setExpandedCountries(prev => ({ ...prev, [country]: !prev[country] }));
    };

    const toggleCity = (city: string) => {
        setExpandedCities(prev => ({ ...prev, [city]: !prev[city] }));
    };

    const ceoId = agents.find(a => (a.role === 'CEO' || a.role === 'ceo') && !a.isCEOInstruction)?.uid;

    return (
        <div className="h-[calc(100vh-100px)] flex bg-[#050505] border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
            {/* Contacts Sidebar */}
            <div className={`w-full md:w-80 flex flex-col border-r border-white/5 ${selectedAgent ? 'hidden md:flex' : 'flex'}`}>
                <div className="p-6 bg-[#0A0A0A] border-b border-white/5">
                    <h1 className="text-xl font-black text-white uppercase italic tracking-tighter mb-4">Communications</h1>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
                        <input 
                            type="text"
                            placeholder="Rechercher un agent..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full bg-[#121212] border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white focus:outline-none focus:border-[#F59E0B]/40"
                        />
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto bg-[#080808] custom-scrollbar">
                    {loading ? (
                        <div className="p-6 space-y-4">
                            {[1,2,3,4].map(i => <div key={i} className="h-16 bg-white/5 rounded-xl animate-pulse" />)}
                        </div>
                    ) : searchQuery ? (
                        <div className="space-y-4 p-4 lg:p-6 overflow-y-auto">
                            {filteredAgents.map(agent => {
                                const chatInfo = activeChats[agent.uid];
                                const unreadCount = chatInfo?.unreadCount?.[profile.uid] || 0;
                                const isSelected = selectedAgent?.uid === agent.uid;
                                const isSAV = agent.isSAV;
                                const isSupervision = agent.isSupervision;
                                const isCEOContact = (agent.role === 'CEO' || agent.role === 'ceo') && !isSupervision && !agent.isCEOInstruction;
                                const hasUnreadFromCEO = isCEOContact && unreadCount > 0;

                                return (
                                    <button 
                                        key={agent.uid + (isSupervision ? '_sup' : '')} 
                                        onClick={() => startOrOpenChat(agent)}
                                        className={`w-full py-3 px-4 flex items-center gap-4 transition-all rounded-2xl border ${isSelected ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30' : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'} ${isCEOContact ? 'border border-[#FFD700]/30 bg-[#FFD700]/5 shadow-[0_0_15px_rgba(255,215,0,0.05)]' : ''}`}
                                    >
                                        <div className="relative">
                                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs border ${isSupervision ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : isSAV ? 'bg-red-500/10 text-red-500 border-red-500/20' : isCEOContact ? 'bg-[#FFD700] text-black border-[#FFD700]' : isSelected ? 'bg-[#F59E0B] text-black border-[#F59E0B]' : 'bg-[#1A1A1A] text-white border-white/10'}`}>
                                                {isSupervision ? <Eye size={16} /> : isSAV ? <Shield size={16} /> : agent.name?.charAt(0)}
                                            </div>
                                            <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-[#080808]"></div>
                                        </div>
                                        <div className="flex-1 text-left overflow-hidden">
                                            <div className="flex items-center justify-between">
                                                <div className="flex flex-col overflow-hidden">
                                                    <h4 className={`text-[11px] font-black uppercase truncate ${isSelected ? 'text-white' : isCEOContact ? 'text-[#FFD700]' : 'text-gray-300'} ${hasUnreadFromCEO ? 'animate-pulse-slow' : ''}`}>
                                                        {agent.displayName || agent.name}
                                                    </h4>
                                                    {chatInfo?.lastMessage && (
                                                        <p className="text-[9px] text-gray-500 truncate mt-0.5 italic">
                                                            {chatInfo.lastMessage}
                                                        </p>
                                                    )}
                                                </div>
                                                {unreadCount > 0 && (
                                                    <span className="bg-[#F59E0B] text-black text-[9px] px-1.5 py-0.5 rounded-full font-black">
                                                        {unreadCount}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    ) : profile.role === 'merchant' ? (
                        /* Simplified Flat List for Merchants */
                        <div className="p-2 space-y-2">
                            {filteredAgents.map(agent => {
                                const chatInfo = activeChats[agent.uid];
                                const unreadCount = chatInfo?.unreadCount?.[profile.uid] || 0;
                                const isSelected = selectedAgent?.uid === agent.uid;
                                const isSAV = agent.isSAV;

                                return (
                                    <button
                                        key={agent.id}
                                        onClick={() => startOrOpenChat(agent)}
                                        className={`w-full py-4 px-6 flex items-center gap-4 transition-all rounded-2xl border ${isSelected ? 'bg-[#F59E0B]/10 border-[#F59E0B]/30' : 'bg-white/[0.02] border-white/5 hover:bg-white/[0.05]'}`}
                                    >
                                        <div className="relative">
                                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm border ${isSAV ? 'bg-red-500/10 text-red-500 border-red-500/20' : isSelected ? 'bg-[#F59E0B] text-black border-[#F59E0B]' : 'bg-[#1A1A1A] text-white border-white/10'}`}>
                                                {isSAV ? <Shield className="w-5 h-5" /> : agent.name?.charAt(0)}
                                            </div>
                                            <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-500 border-2 border-[#080808]"></div>
                                        </div>
                                        <div className="flex-1 text-left overflow-hidden">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex flex-col overflow-hidden">
                                                    <h4 className={`text-[12px] font-black uppercase truncate ${isSelected ? 'text-white' : 'text-gray-300'}`}>
                                                        {agent.displayName || agent.name}
                                                    </h4>
                                                    <span className="text-[8px] font-bold text-gray-500 uppercase tracking-widest">
                                                        {isSAV ? 'Support Client Local' : 'Votre Agent Référent'}
                                                    </span>
                                                </div>
                                                {unreadCount > 0 && (
                                                    <span className="bg-[#F59E0B] text-black text-[9px] px-1.5 py-0.5 rounded-full font-black animate-bounce">
                                                        {unreadCount}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        sortedCountries.map(country => {
                            const cities = groupedContacts[country];
                            return (
                                <div key={country} className="border-b border-white/[0.05]">
                                    <button 
                                        onClick={() => toggleCountry(country)}
                                        className={`w-full p-4 flex items-center justify-between transition-colors ${country.includes('DIRECTION GÉNÉRALE') ? 'bg-[#FFD700]/10 border-l-4 border-[#FFD700]' : 'bg-white/[0.02] hover:bg-white/[0.04]'}`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className="text-lg">{country.includes('DIRECTION GÉNÉRALE') ? '🦁' : getCountryFlag(country)}</span>
                                            <span className={`text-[11px] font-black uppercase tracking-widest ${country.includes('DIRECTION GÉNÉRALE') ? 'text-[#FFD700]' : 'text-gray-400'}`}>{country}</span>
                                        </div>
                                        {expandedCountries[country] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                    
                                    {expandedCountries[country] && (
                                        <div className="bg-black/20">
                                            {Object.entries(cities).map(([city, contacts]) => (
                                                <div key={city}>
                                                    <button 
                                                        onClick={() => toggleCity(city)}
                                                        className="w-full px-6 py-3 flex items-center justify-between hover:bg-white/[0.02]"
                                                    >
                                                        <div className="flex items-center gap-2 text-gray-500">
                                                            {country.includes('DIRECTION GÉNÉRALE') ? <Shield size={12} className="text-[#FFD700]" /> : <MapPin size={12} className="text-[#F59E0B]/50" />}
                                                            <span className={`text-[10px] font-bold uppercase tracking-tighter ${country.includes('DIRECTION GÉNÉRALE') ? 'text-[#FFD700]/80' : ''}`}>{city}</span>
                                                        </div>
                                                        {expandedCities[city] ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                    </button>

                                                    {expandedCities[city] && (
                                                        <div className="space-y-1 py-1">
                                                            {contacts.map(agent => {
                                                                const chatInfo = activeChats[agent.uid];
                                                                const unreadCount = chatInfo?.unreadCount?.[profile.uid] || 0;
                                                                const isSelected = selectedAgent?.uid === agent.uid;
                                                                const isSAV = agent.isSAV;
                                                                const isSupervision = agent.isSupervision;
                                                                const isCEOContact = (agent.role === 'CEO' || agent.role === 'ceo') && !isSupervision && !agent.isCEOInstruction;
                                                                const hasUnreadFromCEO = isCEOContact && unreadCount > 0;

                                                                return (
                                                                    <button 
                                                                        key={agent.uid + (isSupervision ? '_sup' : '')} 
                                                                        onClick={() => startOrOpenChat(agent)}
                                                                        className={`w-full py-3 px-10 flex items-center gap-4 transition-all ${isSelected ? 'bg-[#F59E0B]/10 border-l-2 border-[#F59E0B]' : 'hover:bg-white/[0.02]'} ${isCEOContact ? 'border border-[#FFD700]/30 bg-[#FFD700]/5 my-1 mx-2 rounded-xl w-[calc(100%-1rem)] shadow-[0_0_15px_rgba(255,215,0,0.05)]' : ''}`}
                                                                    >
                                                                        <div className="relative">
                                                                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs border ${isSupervision ? 'bg-purple-500/10 text-purple-400 border-purple-500/20' : isSAV ? 'bg-red-500/10 text-red-500 border-red-500/20' : isCEOContact ? 'bg-[#FFD700] text-black border-[#FFD700]' : isSelected ? 'bg-[#F59E0B] text-black border-[#F59E0B]' : 'bg-[#1A1A1A] text-white border-white/10'}`}>
                                                                                {isSupervision ? <Eye size={16} /> : isSAV ? <Shield size={16} /> : agent.name?.charAt(0)}
                                                                            </div>
                                                                            <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-[#080808]"></div>
                                                                        </div>
                                                                        <div className="flex-1 text-left overflow-hidden">
                                                                            <div className="flex items-center justify-between">
                                                                                <div className="flex flex-col overflow-hidden">
                                                                                    <h4 className={`text-[11px] font-black uppercase truncate ${isSelected ? 'text-white' : isCEOContact ? 'text-[#FFD700]' : 'text-gray-300'} ${hasUnreadFromCEO ? 'animate-pulse-slow' : ''}`}>
                                                                                        {agent.displayName || agent.name}
                                                                                    </h4>
                                                                                    {chatInfo?.lastMessage && (
                                                                                        <p className="text-[9px] text-gray-500 truncate mt-0.5 italic">
                                                                                            {chatInfo.lastMessage}
                                                                                        </p>
                                                                                    )}
                                                                                </div>
                                                                                {unreadCount > 0 && (
                                                                                    <span className="bg-[#F59E0B] text-black text-[9px] px-1.5 py-0.5 rounded-full font-black">
                                                                                        {unreadCount}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>

            {/* Chat Area */}
            <div className={`flex-1 flex flex-col ${!selectedAgent ? 'hidden md:flex' : 'flex'}`}>
                {selectedAgent ? (
                    <div className="flex flex-col h-full bg-[#050505]">
                        <div className="md:hidden p-4 bg-[#0A0A0A] border-b border-white/5">
                            <button 
                                onClick={() => setSelectedAgent(null)}
                                className="flex items-center gap-2 text-[#F59E0B] font-black uppercase text-[10px] tracking-widest"
                            >
                                ← Retour aux agents
                            </button>
                        </div>
                        <ChatWindow 
                            convoId={selectedAgent.chatId || [profile.uid, (selectedAgent.uid || selectedAgent.id)].sort().join("_")}
                            currentUser={profile}
                            otherUser={selectedAgent}
                            isReadOnly={selectedAgent.isReadOnly}
                            ceoId={ceoId}
                        />
                    </div>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center opacity-10 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')]">
                        <MessageCircle className="w-24 h-24 mb-4" />
                        <h2 className="text-3xl font-black uppercase italic tracking-[0.2em]">Sélectionnez une discussion</h2>
                        <p className="text-sm font-bold tracking-[0.5em] mt-2">BIZAFLOW PRIVATE MESSAGING</p>
                    </div>
                )}
            </div>
        </div>
    );
}
