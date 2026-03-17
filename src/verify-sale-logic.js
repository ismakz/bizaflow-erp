
// Verification of $2.00 regular sale logic
const AGENT_COMMISSION = 0.10; // 5% of 2.00
const DIRECTOR_COMMISSION = 0.10; // 5% of 2.00
const CEO_REVENUE = 1.80; // 90% of 2.00
const SALE_PRICE = 2.00;

function simulateSale(currentAgentBalance, currentDirectorPerf, currentCeoRevenue) {
    console.log(`--- Simulation Regular Sale (Price: ${SALE_PRICE}$) ---`);

    // Agent update
    let newAgentBalance = parseFloat((currentAgentBalance + AGENT_COMMISSION).toFixed(2));
    console.log(`Agent: ${currentAgentBalance.toFixed(2)}$ -> ${newAgentBalance.toFixed(2)}$ (Diff: +${(newAgentBalance - currentAgentBalance).toFixed(2)}$)`);

    // Director update
    let newDirectorPerf = parseFloat((currentDirectorPerf + DIRECTOR_COMMISSION).toFixed(2));
    console.log(`Director: ${currentDirectorPerf.toFixed(2)}$ -> ${newDirectorPerf.toFixed(2)}$ (Diff: +${(newDirectorPerf - currentDirectorPerf).toFixed(2)}$)`);

    // CEO update
    let newCeoRevenue = parseFloat((currentCeoRevenue + CEO_REVENUE).toFixed(2));
    console.log(`CEO: ${currentCeoRevenue.toFixed(2)}$ -> ${newCeoRevenue.toFixed(2)}$ (Diff: +${(newCeoRevenue - currentCeoRevenue).toFixed(2)}$)`);

    return { newAgentBalance, newDirectorPerf, newCeoRevenue };
}

console.log("\n--- Testing Regular Sale Accumulation (3 Sales) ---");
let agent = 0, director = 0, ceo = 0;
for (let i = 1; i <= 3; i++) {
    console.log(`Sale #${i}:`);
    let result = simulateSale(agent, director, ceo);
    agent = result.newAgentBalance;
    director = result.newDirectorPerf;
    ceo = result.newCeoRevenue;
}

console.log(`\nFinal Totals after 3 sales:`);
console.log(`Agent: ${agent.toFixed(2)}$ (Expected: 0.30)`);
console.log(`Director: ${director.toFixed(2)}$ (Expected: 0.30)`);
console.log(`CEO: ${ceo.toFixed(2)}$ (Expected: 5.40)`);

if (agent === 0.30 && director === 0.30 && ceo === 5.40) {
    console.log("\nSUCCESS: All math is correct and clean (no more 1.18 or 3.18 pollution)");
} else {
    console.log("\nFAILURE: Math discrepancy found.");
}
