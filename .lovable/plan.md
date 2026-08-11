
## 🎯 Layer 2C-4: Timezone, Class Binding & Consent

This plan implements critical server-side corrections for the automated attendance flow.

### 🛠️ Technical Changes

#### 1. Server-Side Recognition Logic
- **File:** `src/services/biometrics/recognition.functions.ts`
- **Timezone Fix (P0):**
    - Implement BRT (`America/Sao_Paulo`) conversion for `new Date()`.
    - Calculate day of week and class windows based on BRT.
- **Student-Class Validation (P1):**
    - Add a lookup in `class_enrollments` to verify the student is active in the identified `class_id`.
    - Return `STUDENT_NOT_ENROLLED_IN_CLASS` if missing.
- **Consent Hardening (P2):**
    - Add an explicit query to `facial_consents` to verify the most recent consent is `consent_given = true`.

#### 2. Verification
- Validate the logic against UTC/BRT offsets (BRT is typically UTC-3).
- Verify idempotency remains protected by the existing DB constraint.

### ⚠️ Constraints
- **Landing Page:** Strictly read-only. No changes to `src/routes/index.tsx`.
- **Face API:** No changes to detection thresholds or descriptor generation.
- **Database:** No schema changes or RLS modifications.
