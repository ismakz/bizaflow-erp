'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, UserProfile } from './firebase';

interface AuthContextType {
    user: User | null;
    profile: UserProfile | null;
    loading: boolean;
    tenantData: any | null;
    employerName: string | null;
    isMerchantApproved: boolean;
    isAbonnementActif: boolean;
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    profile: null,
    loading: true,
    tenantData: null,
    employerName: null,
    isMerchantApproved: true,
    isAbonnementActif: true,
});

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useState<User | null>(null);
    const [profile, setProfile] = useState<UserProfile | null>(null);
    const [tenantData, setTenantData] = useState<any | null>(null);
    const [employerName, setEmployerName] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            setUser(user);

            try {
                if (user) {
                    // Fetch user profile and tenant data in real-time
                    let userDocRef = doc(db, 'users', user.uid);
                    const initialSnap = await getDoc(userDocRef);

                    // Fallback for members created before UID fix (saved by email)
                    if (!initialSnap.exists() && user.email) {
                        const emailDocRef = doc(db, 'users', user.email);
                        const emailSnap = await getDoc(emailDocRef);
                        if (emailSnap.exists()) {
                            userDocRef = emailDocRef;
                        }
                    }

                    const profileUnsubscribe = onSnapshot(userDocRef, async (userDoc: any) => {
                        try {
                            if (userDoc.exists()) {
                                const userData = userDoc.data() as UserProfile;
                                setProfile(userData);

                                if (userData.role !== 'member') {
                                    // Resolve Employer Name for Staff/Agents (skip for members)
                                    if (userData.merchantId) {
                                        const merchantDoc = await getDoc(doc(db, 'users', userData.merchantId));
                                        if (merchantDoc.exists()) {
                                            const mData = merchantDoc.data();
                                            setEmployerName(mData.businessName || null);
                                        }
                                    } else if (
                                        userData.role === 'employee' &&
                                        (userData.companyId || userData.hrInstitutionId)
                                    ) {
                                        const cid = userData.companyId || userData.hrInstitutionId!;
                                        const instDoc = await getDoc(doc(db, 'users', cid));
                                        if (instDoc.exists()) {
                                            const mData = instDoc.data();
                                            setEmployerName(mData.businessName || mData.name || null);
                                        } else setEmployerName(null);
                                    } else if (userData.role === 'merchant' || userData.role === 'agent') {
                                        setEmployerName(userData.businessName || userData.name || null);
                                    }

                                    if (userData.tenantId) {
                                        const tenantDoc = await getDoc(doc(db, 'tenants', userData.tenantId));
                                        if (tenantDoc.exists()) {
                                            setTenantData({ id: userData.tenantId, ...tenantDoc.data() });
                                        }
                                    }
                                }
                            } else {
                                // Document completely missing or deleted
                                setProfile(null);
                            }
                        } catch (err) {
                            console.error("Error in onSnapshot listener:", err);
                        } finally {
                            setLoading(false);
                        }
                    });

                    return () => {
                        profileUnsubscribe();
                    };
                } else {
                    setProfile(null);
                    setTenantData(null);
                    setEmployerName(null);
                    setLoading(false);
                }
            } catch (error) {
                console.error("AuthContext Initialization Error:", error);
                setLoading(false);
            }
        });

        return () => unsubscribe();
    }, []);

    const isMerchantApproved = profile?.role === 'merchant' ? profile.isApproved === true : true;
    const isAbonnementActif =
        profile?.role === 'CEO' ||
        profile?.role === 'agent' ||
        profile?.role === 'director' ||
        profile?.role === 'employee'
            ? true
            : profile?.status === 'ABONNEMENT ACTIF';

    return (
        <AuthContext.Provider value={{
            user,
            profile,
            loading,
            tenantData,
            employerName,
            isMerchantApproved,
            isAbonnementActif
        }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
