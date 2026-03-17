import admin from 'firebase-admin';

async function resetPassword() {
    console.log("Initializing Firebase Admin...");

    // Attempting to initialize with default credentials (requires being logged in via CLI)
    admin.initializeApp({
        projectId: "bizaflow-erp"
    });

    const email = "ceo@bizaflow.com";
    const newPassword = "Bizaflow2026!";

    try {
        console.log(`Searching for user with email: ${email}`);
        const user = await admin.auth().getUserByEmail(email);

        console.log(`User found (UID: ${user.uid}). Updating password...`);
        await admin.auth().updateUser(user.uid, {
            password: newPassword
        });

        console.log(`SUCCESS: Password has been reset to: ${newPassword}`);
    } catch (error) {
        if (error.code === 'auth/user-not-found') {
            console.error("ERROR: User not found.");
        } else {
            console.error("ADMIN_ERROR:", error.message);
        }
    }
}

resetPassword().then(() => process.exit(0)).catch(err => {
    console.error("FATAL_ERROR:", err);
    process.exit(1);
});
