import fetch from 'node-fetch';

const API_KEY = "AIzaSyB4SQbj1NAxx0UjkIVB0ZW0Gm7dYLpLGUU";
const email = "ceo@bizaflow.com";

async function sendReset() {
    console.log(`Triggering password reset email for: ${email}`);

    const url = `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${API_KEY}`;

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                requestType: "PASSWORD_RESET",
                email: email
            })
        });

        const data = await response.json();
        if (response.ok) {
            console.log("SUCCESS: Password reset email sent! Please check your inbox (and spam).");
        } else {
            console.error("API_ERROR:", data.error.message);
        }
    } catch (err) {
        console.error("FETCH_ERROR:", err.message);
    }
}

sendReset();
