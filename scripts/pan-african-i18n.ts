/**
 * BIZAFLOW — Pan-African i18n pipeline
 *
 * - PT, ES: DeepL API (official languages) — set DEEPL_API_KEY
 * - wo, yo, ha, sg, lu: OpenAI chat model (contextual local banking tone) — set OPENAI_API_KEY
 *
 * Output: merges translations into `src/locales/<lang>.json` as PARTIAL dictionaries
 * (keys missing in file still fall back to fr.json at runtime via mergeWithFr).
 *
 * Usage:
 *   npx tsx scripts/pan-african-i18n.ts --lang=pt
 *   npx tsx scripts/pan-african-i18n.ts --all --limit=80
 *   npx tsx scripts/pan-african-i18n.ts --lang=ha --dry-run
 *
 * Env:
 *   DEEPL_API_KEY       — DeepL Free or Pro
 *   DEEPL_API_URL       — optional, default https://api-free.deepl.com/v2/translate (use api.deepl.com for Pro)
 *   OPENAI_API_KEY
 *   OPENAI_MODEL        — optional, default gpt-4o-mini
 */

import * as fs from 'fs';
import * as path from 'path';

/** Exécuter depuis la racine du dépôt (`npm run i18n:pan-african`). */
const ROOT = process.cwd();
const FR_PATH = path.join(ROOT, 'src', 'locales', 'fr.json');
const LOCALES_DIR = path.join(ROOT, 'src', 'locales');

const DEEPL_LANGS = ['pt', 'es'] as const;
const OPENAI_LANGS = ['wo', 'yo', 'ha', 'sg', 'lu'] as const;

type DeeplLang = (typeof DEEPL_LANGS)[number];
type OpenAILang = (typeof OPENAI_LANGS)[number];
type TargetLang = DeeplLang | OpenAILang;

const DEEPL_TARGET: Record<DeeplLang, string> = {
    pt: 'PT-PT',
    es: 'ES',
};

const OPENAI_LOCALE_META: Record<
    OpenAILang,
    { label: string; region: string; scriptNote: string }
> = {
    wo: {
        label: 'Wolof',
        region: 'Senegal & WAEMU mobile-money / banking French-Wolof diglossia',
        scriptNote: 'Use natural Wolof for UI; French loanwords (guichet, compte, KYC) allowed where standard.',
    },
    yo: {
        label: 'Yoruba',
        region: 'Nigeria & West Africa; Yoruba banking register',
        scriptNote: 'Tone marks where usual in modern Yoruba UI; keep microfinance terms clear.',
    },
    ha: {
        label: 'Hausa',
        region: 'Nigeria, Niger, Sahel; standard Hausa financial terms',
        scriptNote: 'Latin Boko script; albashi, bashi, asusu for payroll/loans/accounts.',
    },
    sg: {
        label: 'Sango',
        region: 'Central African Republic; official Sango with French institutional terms when fixed',
        scriptNote: 'Sango orthography; mbïngî, konti, guichet in common CAR usage.',
    },
    lu: {
        label: 'Tshiluba (Luba-Kasai)',
        region: 'DRC Kasai; Francophone banking context',
        scriptNote: 'Tshiluba forms; French microfinance terms may appear in compounds where local standard.',
    },
};

const PLACEHOLDER_TOKEN = /\{\{[^}]+\}\}/g;

function protectPlaceholders(s: string): { out: string; map: Map<string, string> } {
    const map = new Map<string, string>();
    let i = 0;
    const out = s.replace(PLACEHOLDER_TOKEN, (m) => {
        const key = `⟦${i++}⟧`;
        map.set(key, m);
        return key;
    });
    return { out, map };
}

function restorePlaceholders(s: string, map: Map<string, string>): string {
    let r = s;
    for (const [k, v] of map) r = r.split(k).join(v);
    return r;
}

async function translateDeepL(
    strings: string[],
    target: DeeplLang,
    apiKey: string,
    apiUrl: string,
): Promise<string[]> {
    const body = new URLSearchParams();
    body.set('auth_key', apiKey);
    body.set('source_lang', 'FR');
    body.set('target_lang', DEEPL_TARGET[target]);
    for (const t of strings) body.append('text', t);

    const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`DeepL HTTP ${res.status}: ${errText}`);
    }
    const data = (await res.json()) as { translations: { text: string }[] };
    if (!data.translations || data.translations.length !== strings.length) {
        throw new Error(`DeepL: expected ${strings.length} segments, got ${data.translations?.length ?? 0}`);
    }
    return data.translations.map((x) => x.text);
}

async function translateOpenAIBatch(
    payload: Record<string, string>,
    lang: OpenAILang,
    apiKey: string,
    model: string,
): Promise<Record<string, string>> {
    const meta = OPENAI_LOCALE_META[lang];
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
                {
                    role: 'system',
                    content: [
                        `You translate JSON values of a BIZAFLOW ERP web app from French to ${meta.label} (${lang}).`,
                        `Regional context: ${meta.region}.`,
                        meta.scriptNote,
                        '',
                        'Banking sense (not literal word-by-word if misleading):',
                        '- Dépôt / dépôt de fonds → local term for deposit INTO a customer account.',
                        '- Retrait → withdrawal FROM account / cash-out at teller.',
                        '- Crédit → loan product or credit in microfinance, not "belief".',
                        '- Salaire → salary / payroll (brut, net, paie).',
                        '',
                        'Rules:',
                        '- Output a single JSON object with the SAME keys as input; values only translated.',
                        '- Preserve tokens ⟦0⟧ ⟦1⟧ … exactly as they appear (they will be restored to {{...}}).',
                        '- Do not add or remove keys.',
                    ].join('\n'),
                },
                { role: 'user', content: JSON.stringify(payload) },
            ],
        }),
    });
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`OpenAI HTTP ${res.status}: ${errText}`);
    }
    const data = (await res.json()) as {
        choices: { message: { content: string } }[];
    };
    const raw = data.choices[0]?.message?.content;
    if (!raw) throw new Error('OpenAI: empty response');
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed;
}

function parseArgs(argv: string[]) {
    const out: { lang?: TargetLang; all?: boolean; dryRun?: boolean; limit?: number; batch?: number } = {};
    for (const a of argv) {
        if (a.startsWith('--lang=')) out.lang = a.slice(7) as TargetLang;
        if (a === '--all') out.all = true;
        if (a === '--dry-run') out.dryRun = true;
        if (a.startsWith('--limit=')) out.limit = Math.max(1, parseInt(a.slice(8), 10) || 5000);
        if (a.startsWith('--batch=')) out.batch = Math.max(5, parseInt(a.slice(8), 10) || 35);
    }
    if (!out.limit) out.limit = 5000;
    if (!out.batch) out.batch = 35;
    return out;
}

function sortKeys(obj: Record<string, string>): Record<string, string> {
    return Object.keys(obj)
        .sort()
        .reduce<Record<string, string>>((acc, k) => {
            acc[k] = obj[k];
            return acc;
        }, {});
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const deeplKey = process.env.DEEPL_API_KEY ?? '';
    const deeplUrl =
        process.env.DEEPL_API_URL ?? 'https://api-free.deepl.com/v2/translate';
    const openaiKey = process.env.OPENAI_API_KEY ?? '';
    const openaiModel = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

    const frRaw = fs.readFileSync(FR_PATH, 'utf8');
    const fr = JSON.parse(frRaw) as Record<string, string>;
    const keys = Object.keys(fr);
    const slice = keys.slice(0, args.limit);

    let targets: TargetLang[] = [];
    if (args.all) targets = [...DEEPL_LANGS, ...OPENAI_LANGS];
    else if (args.lang) targets = [args.lang];
    else {
        console.error('Specify --lang=<code> or --all');
        process.exit(1);
    }

    for (const lang of targets) {
        const outPath = path.join(LOCALES_DIR, `${lang}.json`);
        const existing: Record<string, string> = fs.existsSync(outPath)
            ? (JSON.parse(fs.readFileSync(outPath, 'utf8')) as Record<string, string>)
            : {};

        const toTranslate = slice.filter((k) => typeof fr[k] === 'string');
        console.log(`\n=== ${lang} — ${toTranslate.length} keys (limit ${args.limit}) ===`);

        if (args.dryRun) {
            console.log('Dry run: no file written.');
            continue;
        }

        if (DEEPL_LANGS.includes(lang as DeeplLang)) {
            if (!deeplKey) {
                console.error('Missing DEEPL_API_KEY for', lang);
                process.exit(1);
            }
            const merged = { ...existing };
            const batchSize = 45;
            for (let i = 0; i < toTranslate.length; i += batchSize) {
                const batchKeys = toTranslate.slice(i, i + batchSize);
                const protectedList = batchKeys.map((k) => protectPlaceholders(fr[k]));
                const translated = await translateDeepL(
                    protectedList.map((p) => p.out),
                    lang as DeeplLang,
                    deeplKey,
                    deeplUrl,
                );
                batchKeys.forEach((k, j) => {
                    merged[k] = restorePlaceholders(translated[j] ?? '', protectedList[j].map);
                });
                console.log(`  DeepL batch ${i / batchSize + 1}: ${batchKeys.length} keys`);
                await new Promise((r) => setTimeout(r, 300));
            }
            fs.writeFileSync(outPath, JSON.stringify(sortKeys(merged), null, 4) + '\n', 'utf8');
        } else if (OPENAI_LANGS.includes(lang as OpenAILang)) {
            if (!openaiKey) {
                console.error('Missing OPENAI_API_KEY for', lang);
                process.exit(1);
            }
            const merged = { ...existing };
            const bsz = args.batch ?? 35;
            for (let i = 0; i < toTranslate.length; i += bsz) {
                const batchKeys = toTranslate.slice(i, i + bsz);
                const rows = batchKeys.map((k) => {
                    const p = protectPlaceholders(fr[k]);
                    return { k, out: p.out, map: p.map };
                });
                const payload = Object.fromEntries(rows.map((r) => [r.k, r.out]));
                const result = await translateOpenAIBatch(
                    payload,
                    lang as OpenAILang,
                    openaiKey,
                    openaiModel,
                );
                for (const r of rows) {
                    const rawVal = result[r.k];
                    if (typeof rawVal === 'string') {
                        merged[r.k] = restorePlaceholders(rawVal, r.map);
                    }
                }
                console.log(`  OpenAI batch ${Math.floor(i / bsz) + 1}: ${batchKeys.length} keys`);
                await new Promise((res) => setTimeout(res, 400));
            }
            fs.writeFileSync(outPath, JSON.stringify(sortKeys(merged), null, 4) + '\n', 'utf8');
        } else {
            console.error('Unknown lang:', lang);
            process.exit(1);
        }
        console.log('Wrote', outPath);
    }
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
