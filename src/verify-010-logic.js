
// Verification of $2.00 logic
const AGENT_COMMISSION = 0.10;
const DIRECTOR_COMMISSION = 0.10;
const CEO_REVENUE = 1.80;
const TARGET_ACTIVATION_AMOUNT = 2.00;

function simulateActivation(currentAgentBalance, currentDirectorPerf) {
    console.log(`--- Simulation Activation (Amount: ${TARGET_ACTIVATION_AMOUNT}$) ---`);

    // Agent update
    let newAgentBalance = parseFloat((currentAgentBalance + AGENT_COMMISSION).toFixed(2));
    console.log(`Agent: ${currentAgentBalance.toFixed(2)}$ -> ${newAgentBalance.toFixed(2)}$ (Diff: +${(newAgentBalance - currentAgentBalance).toFixed(2)}$)`);

    // Director update
    let newDirectorPerf = parseFloat((currentDirectorPerf + DIRECTOR_COMMISSION).toFixed(2));
    console.log(`Director: ${currentDirectorPerf.toFixed(2)}$ -> ${newDirectorPerf.toFixed(2)}$ (Diff: +${(newDirectorPerf - currentDirectorPerf).toFixed(2)}$)`);

    return { newAgentBalance, newDirectorPerf };
}

console.log("\n--- Testing 3 Sales Accumulation ---");
let agentBalance = 0;
let directorPerf = 0;
for (let i = 1; i <= 3; i++) {
    console.log(`Sale #${i}:`);
    let result = simulateActivation(agentBalance, directorPerf);
    agentBalance = result.newAgentBalance;
    directorPerf = result.newDirectorPerf;
}

console.log(`\nFinal Agent Balance after 3 sales: ${agentBalance.toFixed(2)}$`);
if (agentBalance === 0.30) {
    console.log("SUCCESS: Balance is exactly 0.30 (multiple of 0.10)");
} else {
    console.log(`FAILURE: Expected 0.30, got ${agentBalance}`);
}
