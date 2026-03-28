/**
 * Cloud Functions — notifications push (FCM) à la création d'une transaction microfinance.
 * Déployer : depuis la racine du repo, `firebase deploy --only functions`
 */

import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type DocumentData } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";

initializeApp();

type Lang = "en" | "fr";

function resolveLang(preferred?: string): Lang {
    const p = (preferred ?? "fr").toLowerCase();
    if (p.startsWith("en")) return "en";
    return "fr";
}

function fmtMoney(amount: number, currency: string, lang: Lang): string {
    const cur = (currency || "USD").toUpperCase();
    if (cur === "USD") {
        return new Intl.NumberFormat(lang === "en" ? "en-US" : "fr-FR", {
            style: "currency",
            currency: "USD",
        }).format(amount);
    }
    return `${amount.toLocaleString(lang === "en" ? "en-US" : "fr-FR")} ${cur}`;
}

function notificationCopy(d: DocumentData, lang: Lang): { title: string; body: string } {
    const type = String(d.type ?? "transaction");
    const ref = String(d.reference ?? "");
    const amount = Number(d.amount) || 0;
    const currency = String(d.currency ?? "USD");
    const counterC = d.counterCurrency ? String(d.counterCurrency) : "";
    const counterA = d.counterAmount != null ? Number(d.counterAmount) : NaN;

    const leg =
        counterC && Number.isFinite(counterA)
            ? lang === "en"
                ? ` → ${fmtMoney(counterA, counterC, lang)}`
                : ` → ${fmtMoney(counterA, counterC, lang)}`
            : "";

    const amountStr = fmtMoney(amount, currency, lang);

    const titles: Record<string, Record<Lang, string>> = {
        deposit: { en: "Deposit", fr: "Dépôt" },
        withdrawal: { en: "Withdrawal", fr: "Retrait" },
        loan_disbursement: { en: "Loan disbursement", fr: "Décaissement crédit" },
        loan_repayment: { en: "Loan repayment", fr: "Remboursement crédit" },
        internal_transfer: { en: "Transfer", fr: "Transfert" },
        currency_exchange: { en: "Exchange", fr: "Change" },
        interest_credit: { en: "Interest", fr: "Intérêts" },
        account_fee: { en: "Fee", fr: "Frais" },
        penalty: { en: "Penalty", fr: "Pénalité" },
    };

    const title =
        titles[type]?.[lang] ?? (lang === "en" ? "Transaction" : "Opération");

    const bodyEn = `BIZAFLOW: ${type.replace(/_/g, " ")} ${amountStr}${leg}. Ref: ${ref}`;
    const bodyFr = `BIZAFLOW : ${type.replace(/_/g, " ")} ${amountStr}${leg}. Réf. : ${ref}`;

    return { title, body: lang === "en" ? bodyEn : bodyFr };
}

export const onMfTransactionCreatedNotify = onDocumentCreated(
    {
        document: "mf_transactions/{txnId}",
        region: "europe-west1",
    },
    async (event) => {
        const snap = event.data;
        if (!snap) return;

        const d = snap.data();
        const memberId = d.memberId;
        if (!memberId || typeof memberId !== "string") {
            logger.info("mf_transactions notify: skip (no memberId)");
            return;
        }

        const db = getFirestore();
        const memberRef = db.collection("mf_members").doc(memberId);
        const memberSnap = await memberRef.get();
        if (!memberSnap.exists) {
            logger.warn("mf_transactions notify: member not found", { memberId });
            return;
        }

        const m = memberSnap.data()!;
        const raw = m.fcmTokens;
        const tokens: string[] = Array.isArray(raw)
            ? raw.filter((t): t is string => typeof t === "string" && t.length > 20)
            : [];

        if (tokens.length === 0) {
            logger.info("mf_transactions notify: no FCM tokens", { memberId });
            return;
        }

        const lang = resolveLang(m.preferredLanguage as string | undefined);
        const { title, body } = notificationCopy(d, lang);

        const messaging = getMessaging();
        const res = await messaging.sendEachForMulticast({
            tokens,
            notification: { title, body },
            data: {
                reference: String(d.reference ?? ""),
                type: String(d.type ?? ""),
                transactionId: snap.id,
            },
        });

        if (res.failureCount > 0) {
            const invalid: string[] = [];
            res.responses.forEach((r, i) => {
                if (!r.success) {
                    const code = r.error?.code ?? "";
                    if (
                        code === "messaging/registration-token-not-registered" ||
                        code === "messaging/invalid-registration-token"
                    ) {
                        invalid.push(tokens[i]);
                    }
                }
            });
            if (invalid.length > 0) {
                try {
                    await memberRef.update({
                        fcmTokens: FieldValue.arrayRemove(...invalid),
                        updatedAt: FieldValue.serverTimestamp(),
                    });
                } catch (e) {
                    logger.error("Failed to prune FCM tokens", e);
                }
            }
        }

        logger.info("mf_transactions notify sent", {
            memberId,
            success: res.successCount,
            failure: res.failureCount,
        });
    },
);
