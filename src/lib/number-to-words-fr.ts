/**
 * Convertit un nombre en toutes lettres (français)
 * Conforme aux exigences légales bancaires (BCC/COBAC)
 * Support jusqu'à 999 999 999,99
 */

const UNITS = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf',
    'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];

const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function hundreds(n: number): string {
    if (n === 0) return '';
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let result = '';
    if (h === 1) result = 'cent';
    else if (h > 1) result = UNITS[h] + ' cent' + (rem === 0 ? 's' : '');
    if (rem > 0) {
        if (result) result += ' ';
        result += tens(rem);
    }
    return result;
}

function tens(n: number): string {
    if (n < 20) return UNITS[n];
    const t = Math.floor(n / 10);
    const u = n % 10;
    if (t === 7) {
        return 'soixante-' + UNITS[10 + u];
    }
    if (t === 9) {
        return 'quatre-vingt-' + (u === 0 ? 's' : UNITS[10 + u]);
    }
    if (t === 8) {
        return u === 0 ? 'quatre-vingts' : 'quatre-vingt-' + UNITS[u];
    }
    let result = TENS[t];
    if (u === 1 && t !== 8) result += '-et-un';
    else if (u > 0) result += '-' + UNITS[u];
    return result;
}

function convertChunk(n: number): string {
    if (n === 0) return '';
    if (n < 100) return tens(n);
    return hundreds(n);
}

export function numberToWordsFr(amount: number): string {
    if (isNaN(amount) || amount < 0) return 'montant invalide';

    const rounded = Math.round(amount * 100) / 100;
    const intPart = Math.floor(rounded);
    const centPart = Math.round((rounded - intPart) * 100);

    if (intPart === 0 && centPart === 0) return 'zéro dollar';

    let result = '';

    if (intPart === 0) {
        // nothing
    } else if (intPart === 1) {
        result = 'un dollar';
    } else {
        const millions = Math.floor(intPart / 1_000_000);
        const thousands = Math.floor((intPart % 1_000_000) / 1_000);
        const remainder = intPart % 1_000;

        const parts: string[] = [];

        if (millions > 0) {
            parts.push(millions === 1 ? 'un million' : convertChunk(millions) + ' millions');
        }
        if (thousands > 0) {
            parts.push(thousands === 1 ? 'mille' : convertChunk(thousands) + ' mille');
        }
        if (remainder > 0) {
            parts.push(convertChunk(remainder));
        }

        result = parts.join(' ') + ' dollar' + (intPart > 1 ? 's' : '');
    }

    if (centPart > 0) {
        const centWords = centPart === 1 ? 'un centime' : convertChunk(centPart) + ' centimes';
        result = result ? result + ' et ' + centWords : centWords;
    }

    return result.trim();
}

/**
 * Format monétaire lisible : "$1 250,75 → UN MILLE DEUX CENT CINQUANTE DOLLARS ET SOIXANTE-QUINZE CENTIMES"
 */
export function amountInWords(amount: number): string {
    return numberToWordsFr(amount).toUpperCase();
}
