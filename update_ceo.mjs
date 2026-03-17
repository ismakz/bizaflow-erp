import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc } from "firebase/firestore";

const firebaseConfig = {
    apiKey: "AIzaSyB4SQbj1NAxx0UjkIVB0ZW0Gm7dYLpLGUU",
    authDomain: "bizaflow-erp.firebaseapp.com",
    projectId: "bizaflow-erp",
    storageBucket: "bizaflow-erp.firebasestorage.app",
    messagingSenderId: "787990995622",
    appId: "1:787990995622:web:786e6e6b7088453b140a67",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function forceAccess() {
    const uid = "pBqnwQqM1SO6Wjvh0939IZm8dU13"; // UID found in diagnosis
    const email = "ceo@bizaflow.com";
    
    console.log(`Forcing full CEO access for UID: ${uid} (${email})`);
    
    const userRef = doc(db, "users", uid);
    await setDoc(userRef, {
        uid,
        email,
        name: "CEO BIZAFLOW",
        role: "ceo", // lowercase as requested
        status: "actif",
        isApproved: true,
        canManageCities: true,
        updatedAt: new Date()
    }, { merge: true });

    console.log("SUCCESS: CEO Profile updated in Firestore.");
    process.exit(0);
}

forceAccess().catch(err => {
    console.error("UPDATE_ERROR:", err);
    process.exit(1);
});
