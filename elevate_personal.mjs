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

async function elevate() {
    const uid = "GfzhZBPTB4QzyQdwG7Qddu8joV32";
    const email = "jeanclaude.isma@gmail.com";

    console.log(`Elevating UID: ${uid} (Personal Email: ${email}) to CEO status.`);

    const userRef = doc(db, "users", uid);
    await setDoc(userRef, {
        role: "ceo",
        status: "actif",
        isApproved: true,
        canManageCities: true,
        updatedAt: new Date()
    }, { merge: true });

    console.log("SUCCESS: Personal Account elevated to CEO in Firestore.");
    process.exit(0);
}

elevate().catch(err => {
    console.error("ELEVATE_ERROR:", err);
    process.exit(1);
});
