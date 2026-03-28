
// Verification of $2.00 regular sale logic
const AGENT_COMMISSION = 0.10; // 5% of 2.00
const DIRECTOR_COMMISSION = 0.10; // 5% of 2.00
const CEO_REVENUE = 1.80; // 90% of 2.00
const SALE_PRICE = 2.00;

function simulateSale(currentAgentBalance, currentDirectorPerf, currentCeoRevenue) {
    // Agent update
    let newAgentBalance = parseFloat((currentAgentBalance + AGENT_COMMISSION).toFixed(2));

    // Director update
    let newDirectorPerf = parseFloat((currentDirectorPerf + DIRECTOR_COMMISSION).toFixed(2));

    // CEO update
    let newCeoRevenue = parseFloat((currentCeoRevenue + CEO_REVENUE).toFixed(2));

    return { newAgentBalance, newDirectorPerf, newCeoRevenue };
}

let agent = 0, director = 0, ceo = 0;
for (let i = 1; i <= 3; i++) {
    let result = simulateSale(agent, director, ceo);
    agent = result.newAgentBalance;
    director = result.newDirectorPerf;
    ceo = result.newCeoRevenue;
}

if (agent === 0.30 && director === 0.30 && ceo === 5.40) {
} else {
}
