
// Verification of $2.00 logic
const AGENT_COMMISSION = 0.10;
const DIRECTOR_COMMISSION = 0.10;
const CEO_REVENUE = 1.80;
const TARGET_ACTIVATION_AMOUNT = 2.00;

function simulateActivation(currentAgentBalance, currentDirectorPerf) {
    // Agent update
    let newAgentBalance = parseFloat((currentAgentBalance + AGENT_COMMISSION).toFixed(2));

    // Director update
    let newDirectorPerf = parseFloat((currentDirectorPerf + DIRECTOR_COMMISSION).toFixed(2));

    return { newAgentBalance, newDirectorPerf };
}

let agentBalance = 0;
let directorPerf = 0;
for (let i = 1; i <= 3; i++) {
    let result = simulateActivation(agentBalance, directorPerf);
    agentBalance = result.newAgentBalance;
    directorPerf = result.newDirectorPerf;
}

if (agentBalance === 0.30) {
} else {
}
