import { initializeApp } from "firebase/app";
import { getFirestore, collection, query, where, getDocs } from "firebase/firestore";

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

async function diagnose() {
    const email = "jeanclaude.isma@gmail.com";
    console.log(`Checking Firestore for personal email: ${email}`);

    const usersRef = collection(db, "users");
    const q = query(usersRef, where("email", "==", email));
    const querySnapshot = await getDocs(q);

    if (querySnapshot.empty) {
        console.log("NOT_FOUND: Personal email not found in Firestore users collection.");
    } else {
        querySnapshot.forEach((doc) => {
            const data = doc.data();
            console.log(`FOUND: User exists! UID: ${doc.id}`);
            console.log(`Role: ${data.role}`);
            console.log(`Status: ${data.status}`);
            console.log(`Is Approved: ${data.isApproved}`);
        });
    }
    process.exit(0);
}

diagnose().catch(err => {
    console.error("DIAGNOSE_ERROR:", err);
    process.exit(1);
});
