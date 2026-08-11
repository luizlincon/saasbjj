# Plan: Name Field Standardization

Implement consistent name normalization and validation across the enrollment flow and administrative interfaces, ensuring names follow Brazilian naming conventions (proper capitalization, no double spaces, full names required).

## User Review Required

> [!IMPORTANT]
> This plan focuses on name fields in the enrollment flow (students/guardians) and teacher registration. Existing database records will not be modified.

- Does the list of Brazilian particles (`da`, `de`, `do`, `das`, `dos`, `e`) cover all common cases you'd like to keep in lowercase?
- The "Full Name" validation requires at least two words separated by a space. Is this strict enough?

## Proposed Changes

### 1. Logic Layer
#### [NEW] `src/lib/name-utils.ts`
- Create a `normalizeName(name: string): string` utility:
  - Trim start/end spaces.
  - Replace multiple spaces with a single space.
  - Capitalize every word except for specific particles (`da`, `de`, `do`, `das`, `dos`, `e`).
  - Handle Brazilian accents correctly.
- Create a `isValidFullName(name: string): boolean` utility:
  - Check if the trimmed name contains at least one space and at least two words.

### 2. Validation Layer
#### `src/routes/matricula.tsx`
- Update `studentSchema` Zod validation to use a custom refinement that checks `isValidFullName`.
- Add similar validation for the Guardian field in `next()` and `submit()` functions.
- Update `onBlur` or `onChange` handlers for name inputs to apply `normalizeName`.

#### `src/services/enrollment.functions.ts`
- Integrate `normalizeName` and `isValidFullName` into the `processEnrollmentCheckout` server function to ensure backend integrity.

#### `src/services/students.ts` & `src/services/guardians.ts`
- Apply `normalizeName` before calling Supabase insert/update.

### 3. Administrative Interface
#### `src/services/teachers.ts` (or relevant teacher management route)
- Ensure teacher name registration also uses these utilities.

## Technical Details

- **Normalization Algorithm**: 
  - `name.trim().toLowerCase().split(/\s+/)`
  - Map each word: if it's in the particles list and not the first word, keep lowercase; else capitalize first letter.
  - Join with a single space.
- **Zod Refinement**: `.refine(isValidFullName, { message: "Informe seu nome completo." })`
- **Side Effects**: None. This is a pure logic enhancement for data quality.

## Verification Plan

### Automated Tests
- Create a test script to verify:
  - `luiz lincon` -> `Luiz Lincon`
  - `MARIA DE FATIMA` -> `Maria de Fatima`
  - `  joão   pedro  ` -> `João Pedro`
  - `Luiz` -> Invalid
  - ` ` -> Invalid
  - `Luiz da Silva` -> Valid

### Manual Verification
- Attempt enrollment as an adult with a single name.
- Attempt enrollment as a minor with a single name for the guardian.
- Verify the checkout PIX generation still works with normalized names.
