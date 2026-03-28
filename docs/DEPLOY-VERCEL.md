# Déploiement Bizaflow ERP sur Vercel

## Prérequis

- Compte [Vercel](https://vercel.com) lié au dépôt Git (GitHub / GitLab / Bitbucket).
- Projet Firebase configuré (Auth + Firestore + Storage selon les fonctionnalités utilisées).
- **Firebase Auth → Paramètres → Domaines autorisés** : ajouter votre domaine Vercel (`*.vercel.app` et/ou votre domaine custom), sinon la connexion échouera en production.

## Variables d’environnement (Vercel → Project → Settings → Environment Variables)

| Variable | Où / quand | Description |
|----------|------------|-------------|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Production, Preview, Development | Clé Web Firebase |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Idem | `xxx.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Idem | ID projet |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Idem | Bucket Storage |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Idem | Sender ID |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Idem | App ID |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | **Production** (recommandé) | JSON du compte de service sur **une seule ligne**. Requis pour le portail parent (`/api/parent/session`) et les API microfinance (`/api/microfinance/*`). Même projet Firebase que les `NEXT_PUBLIC_FIREBASE_*`. |
| `DISABLE_PWA` | Optionnel | Mettre `1` si le service worker pose problème après déploiement. |
| `TWILIO_*` / `SMTP_*` / `MF_NOTIFICATION_FROM_EMAIL` | Optionnel | Notifications prêts microfinance (SMS / e-mail) — voir `src/lib/microfinance-loan-notifications-server.ts`. |

Copier le modèle depuis `.env.example` à la racine du repo.

> **Build** : si les variables `NEXT_PUBLIC_*` manquent, le projet peut quand même builder (Firebase lazy-init). En production, définissez-les toutes pour éviter une app cassée au runtime.

## Commandes Vercel

En local (après `npx vercel login` une fois) :

```bash
npm run vercel        # déploiement preview
npm run vercel:prod   # déploiement production
```

Le fichier `vercel.json` fixe notamment :

- `buildCommand`: `npm run build`
- `installCommand`: `npm install`
- `framework`: Next.js

Aucune config spéciale PWA n’est requise côté Vercel si `next.config` gère déjà `next-pwa`.

## Firestore après un déploiement code

À chaque changement de `firestore.rules` ou d’index :

```bash
firebase deploy --only firestore:rules
# si vous utilisez des index composites :
# firebase deploy --only firestore:indexes
```

Collections AVEC récentes à couvrir par les règles : `avec_fines`, `avec_social_collections`, `avec_sessions`, etc.

## Vérifications post-déploiement

1. Connexion `/login` et chargement du dashboard.
2. Module **École** : routes sous `/dashboard/school/...`.
3. Module **AVEC** : `/dashboard/avec` (premium) — encaissement fonds social, amendes, clôture séance.
4. API parent (si activée) : endpoint session + émission de custom token (nécessite `FIREBASE_SERVICE_ACCOUNT_JSON`).

## Domaine personnalisé

Dans Vercel → Project → Settings → Domains : ajouter le domaine et suivre les enregistrements DNS indiqués.
