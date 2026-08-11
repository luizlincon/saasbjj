# Plan: Removal of Biometric Mock (P0 Correction)

Eliminate the `descriptor-v1` mock from `StudentBiometrics.tsx` and replace it with a real biometric capture and embedding process using the existing `face-api.js` infrastructure.

## User Review Required

> [!IMPORTANT]
> This correction adds a camera capture step to the enrollment process. Users will need to grant camera permission in their browser to complete the enrollment.

## Proposed Changes

### Biometric Component
#### [src/components/biometrics/StudentBiometrics.tsx](src/components/biometrics/StudentBiometrics.tsx)
- Add a new state `isCapturing` to track when the camera is active.
- Integrate the `TerminalCamera` component into the enrollment dialog.
- Implement a capture button that triggers `generateFaceEmbedding` on the current camera frame.
- Replace the hardcoded `descriptor: { mock: "descriptor-v1" }` with the real embedding array returned by the processor.
- Add feedback (loading states, success/failure messages) during the capture and processing phase.

### Facial Processor
#### [src/services/biometrics/processor.ts](src/services/biometrics/processor.ts)
- (Verify) Ensure `generateFaceEmbedding` is exported and ready for client-side use (it already is).

## Technical Details
- **Capture Flow**: Consent Dialog -> Open Camera -> User aligns face -> Capture Frame -> `face-api.js` detects face & landmarks -> `face-api.js` generates 128-float descriptor -> Call `enrollFacialProfile` server function with real data.
- **Privacy**: The raw image is processed locally in the browser. Only the 128-float embedding (the "template") is sent to the server. No raw photos are stored unless explicitly requested (currently not part of this P0).

## Verification Plan

### Automated Tests
- Run `vitest` (if available) to ensure biometric services are correctly typed.
- Use Playwright to verify the camera appears in the UI (simulated camera in CI).

### Manual Verification
- Open the Student Profile -> Biometrics section.
- Click "Cadastrar Facial".
- Accept consent.
- Verify camera opens.
- Capture face.
- Verify the request to `enrollFacialProfile` contains a numeric array of length 128 instead of the mock string.
- Check terminal logs to see if models load correctly.
