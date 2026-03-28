# Architectural Audit: COMMERCANT vs ETABLISSEMENT SCOLAIRE Separation

**Date:** 2025-03-17  
**Scope:** Logic separation, navigation guards, VOIR BULLETIN visibility, code clean-up.  
**Instruction:** Do not make major changes yet; fix these inconsistencies tomorrow.

---

## 1. Logic Separation (School-only access)

### 1.1 Who should access school features?

- **ADMIN_ECOLE** and **ENSEIGNANT** (and optionally other school roles) must access: Grading, Bulletins, Classes, Assignments, Scanner, Presence, Frais scolaires.
- **COMMERCANT** (merchant with `businessType` ≠ `school`, no school role) must **never** see or access school features.

### 1.2 Inconsistencies found

| Location | Current behavior | Issue |
|----------|------------------|--------|
| **Bulletins page** (`school/bulletins/page.tsx`) | `isSchool = businessType === 'school' \|\| role === 'admin_ecole'`; then `if (!user \|\| !isSchool) return null` | **ENSEIGNANT is excluded.** Teachers have `role === 'enseignant'` but are not counted as `isSchool`, so the entire page returns `null` for them. Layout redirects teachers to `/dashboard/school/bulletins`, so they hit a blank page. |
| **Students page** (`school/students/page.tsx`) | `if (!user \|\| user.businessType !== 'school') return null` | Only `businessType === 'school'`. ADMIN_ECOLE with a different `businessType` would be blocked. Inconsistent with bulletins/presence which allow `admin_ecole` by role. |
| **Fees page** (`school/fees/page.tsx`) | Same: `user.businessType !== 'school'` only | Same as students. |
| **Frais-scolaires** | Not audited in depth; likely same as fees. | Align guard with a single “can access school” rule. |
| **Scanner page** (`school/scanner/page.tsx`) | `isSchoolUser = businessType === 'school' \|\| role === 'admin_ecole'` | ENSEIGNANT not allowed; only admin_ecole and businessType school. |
| **Presence page** (`school/presence/page.tsx`) | `isSchool = businessType === 'school' \|\| role === 'admin_ecole'` | Same: ENSEIGNANT not allowed. |

**Recommendation:** Define a single **“can access school”** predicate (e.g. in `src/lib/school-logic.ts`): e.g. `businessType === 'school' || role is one of ADMIN_ECOLE, ENSEIGNANT, and optionally other school roles`. Use it for both **page guards** and **data loading** (schoolId / ownerId). Ensure **schoolId** for ENSEIGNANT comes from profile (e.g. `user.schoolId` or employer).

---

## 2. Navigation Guard (Sidebar)

### 2.1 Current behavior

- `menuItems` includes: `gestion_eleves`, `school_fees`, `qr_scanner`, `dossiers_bulletins` with `roles: ["merchant", "staff", "admin"]`.
- First filter: `hasRole = item.roles.some(r => r === user.role)` (case-insensitive). So **any user with role `merchant`** has role for these items.
- **“Specific logic for School”** only runs when `isSchool` is true (e.g. hide `my_stock`, `branches`, etc.). It does **not** hide the four school links when the user is **not** school.

**Result:** A **COMMERCANT** (role = merchant, businessType = standard/retail) **still sees** in the main nav: Gestion Élèves, Frais scolaires, QR Scanner, Dossiers & Bulletins. The “ADMINISTRATION SCOLAIRE” block is correctly shown only when `isSchool`, but the main menu items above it are visible to all merchants.

### 2.2 Fix to apply tomorrow

- **Hide school menu items when user is not school.**  
  In `sidebar.tsx`, in the `.filter(item => { ... })`, add (after role check):  
  `if (['gestion_eleves', 'school_fees', 'qr_scanner', 'dossiers_bulletins'].includes(item.name as string) && !isSchool) return false;`
- Optionally rely on a shared `canAccessSchool(user)` from `school-logic.ts` so `isSchool` and “show school nav” stay in sync.

### 2.3 Firestore queries (schoolId / ownerId)

- **Bulletins:** Uses `schoolId = (user as any)?.schoolId || user?.uid`. Correct for admin; for ENSEIGNANT must use `user.schoolId` (ensure profile has it).
- **Students:** `schoolId = (user as any)?.schoolId || user?.uid`. Same.
- **Fees / Frais-scolaires:** Same pattern. OK once guard allows the right roles.
- **Staff:** `ownerId = (user as any)?.schoolId || user?.uid` and school collections filtered by `ownerId`. Correct for ADMIN_ECOLE.
- **Scanner:** Uses `schoolId` and checks `studentData.schoolId !== schoolId`. Correct.

No incorrect cross-tenant data exposure found; ensure **all** school queries always use the same resolved `schoolId`/`ownerId` from a single helper (e.g. `getSchoolId(user)` in `school-logic.ts`).

---

## 3. “VOIR BULLETIN” button hidden – root cause

### 3.1 Visibility logic (current)

- `showViewBulletin = (roleLC === 'admin_ecole' && hasAtLeastOneGrade) || (isTeacher && activePeriodStatus?.isValidated === true)`  
- `hasAtLeastOneGrade = visibleSubjects.some((s) => typeof studentGrades[s.name] === "number")`  
- No dependency on `totalFees` / `amountPaid` (correct).

### 3.2 Why the button can be “missing”

1. **Page never renders for ENSEIGNANT**  
   Bulletins page uses `if (!user || !isSchool) return null` and `isSchool` does **not** include ENSEIGNANT. So for teachers the whole page (and thus the button) is never shown. **Fix:** Extend `isSchool` (or use a dedicated “can access bulletins” check) to include ENSEIGNANT and optionally other school roles, and ensure they have `schoolId` in profile.

2. **Possible key mismatch for grades**  
   Grades are loaded from Firestore `subjectGrades` and displayed by **subject name** (`studentGrades[s.name]`). If any legacy or alternate code path saved `subjectGrades` keyed by **subject id**, then `studentGrades[s.name]` would be undefined and `hasAtLeastOneGrade` would be false for ADMIN_ECOLE. **Check:** When loading grades, normalize keys to subject name if needed (e.g. map subject id → name using `activeSubjects`).

3. **CSS / overlap**  
   No evidence of a CSS rule hiding the button or another element overlapping it. If after fixing (1) and (2) the button still disappears, inspect the Action column with devtools for overflow or `visibility: hidden` / `display: none` on the row or parent.

### 3.3 Action items

- Extend bulletins page access to ENSEIGNANT (and consistent school role list) so the table (and VOIR BULLETIN) render.
- Optionally: when loading grades from Firestore, if `subjectGrades` is keyed by id, convert to name using `activeSubjects` so `hasAtLeastOneGrade` is reliable.
- Keep VOIR BULLETIN independent of fees; no change needed there.

---

## 4. Code clean-up and consolidation

### 4.1 Target: `src/lib/school-logic.ts` (to create)

Centralize and reuse:

- **`isSchoolUser(profile)`** or **`canAccessSchool(profile)`**: `businessType === 'school' || role in [ADMIN_ECOLE, ENSEIGNANT, ...]`.
- **`getSchoolId(profile)`**: `(profile as any)?.schoolId || profile?.uid` (and document when to use `schoolId` vs `uid`).
- **`canAccessBulletins(profile)`**, **`canAccessStudents(profile)`**, etc., if rules differ per feature (e.g. ENSEIGNANT can open bulletins but not manage classes). Optional first step: single `canAccessSchool` for all school pages.

Then:

- **Bulletins page:** Use shared `isSchoolUser` (or `canAccessSchool`) and `getSchoolId` instead of local `isSchool` / `schoolId`.
- **Students, Fees, Scanner, Presence, Staff:** Same; replace inline `businessType === 'school' || role === 'admin_ecole'` and `schoolId`/`ownerId` with helpers from `school-logic.ts`.

### 4.2 Duplicate / zombie code

| Item | Detail |
|------|--------|
| **Two fee routes** | ` /dashboard/school/fees` (page in `school/fees/page.tsx`) and `/dashboard/school/frais-scolaires` (page in `school/frais-scolaires/page.tsx`). Sidebar and layout use **frais-scolaires**; login redirect (comptable/secrétaire) and dashboard links use **fees**. Result: two similar pages, confusing entry points. **Action:** Choose one canonical route (e.g. frais-scolaires), redirect the other to it, and remove or redirect the duplicate page. |
| **Login redirect** | `src/app/login/page.tsx` line ~49: comptable/secrétaire → `/dashboard/school/fees`. Should point to canonical route (e.g. `/dashboard/school/frais-scolaires`). |
| **Dashboard links** | `src/app/dashboard/page.tsx`: some links push `/dashboard/school/fees`. Align to canonical school fees route. |
| **Redirect page** | `src/app/dashboard/bulletins/page.tsx` only redirects to `/dashboard/school/bulletins`. Keep as-is or remove if no links point to `/dashboard/bulletins`. |
| **Path casing** | Some references use `src\` and some `src/app\` (Windows path style). No functional duplicate; same files. |

### 4.3 Repeated patterns to move into `school-logic.ts`

- `schoolId = (user as any)?.schoolId || user?.uid` (used in bulletins, students, fees, scanner, presence, staff).
- `isSchool = user?.businessType === 'school' || (user?.role as string)?.toLowerCase() === 'admin_ecole'` (and variants that add ENSEIGNANT).
- List of school roles: `['enseignant', 'surveillant', 'comptable', ...]` (sidebar, layout, dashboard). Define once and reuse.

---

## 5. Summary checklist for tomorrow

- [ ] **Navigation:** In sidebar, hide `gestion_eleves`, `school_fees`, `qr_scanner`, `dossiers_bulletins` when `!isSchool` (or `!canAccessSchool(user)`).
- [ ] **Bulletins page:** Allow ENSEIGNANT (and consistent school roles); use shared schoolId; fix `isSchool` so page and VOIR BULLETIN render for teachers when period is validated.
- [ ] **Students / Fees / Scanner / Presence:** Align guards with shared “can access school” (include ADMIN_ECOLE by role; include ENSEIGNANT where appropriate) and use shared `getSchoolId`.
- [ ] **VOIR BULLETIN:** Ensure no dependency on fees; optionally normalize grade keys (id → name) when loading so `hasAtLeastOneGrade` is correct for ADMIN_ECOLE.
- [ ] **Create `src/lib/school-logic.ts`:** Centralize `canAccessSchool`, `getSchoolId`, and optionally role lists; refactor pages to use them.
- [ ] **Routes:** Choose one school fees route (frais-scolaires), redirect the other, update login and dashboard links; remove or redirect duplicate fee page.
- [ ] **No new major features** in this pass; only the above fixes and consolidation.

---

*End of audit.*
