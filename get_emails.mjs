
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc } from "firebase/firestore";

const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function getEmails() {
    const agent = await getDoc(doc(db, "users", "1IxbM3oMfpU4kE9EdTOM9mWmboZ2"));
    const director = await getDoc(doc(db, "users", "sJJU5jpqjqTkmom4HChuWDVaVeh1"));

    console.log("AGENT_EMAIL:" + agent.data()?.email);
    console.log("DIRECTOR_EMAIL:" + director.data()?.email);
}

getEmails().catch(console.error);
