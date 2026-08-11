# Plan — Layer 2C-3: Facial Recognition Laboratory Mode

Implementation of the facial recognition processing chain in a secure laboratory mode within the `/terminal` route.

## User Review Required

> [!IMPORTANT]
> The current implementation uses `face-api.js` (a browser-side port of TensorFlow.js) for local processing. This requires loading pre-trained models (~10MB total).

- **Library**: `face-api.js` (TensorFlow.js)
- **Processing**: Client-side (Local)
- **Persistence**: None (Volatile memory only)

## Proposed Changes

### 1. Database & Security
- Add `facial_match_threshold` to `academy_settings` or a new `biometric_settings` table.
- Create a server function `getEligibleFacialProfiles` to fetch only names, status, and descriptors (minimal PII) for authorized terminals.

### 2. Infrastructure
- Add `face-api.js` dependency.
- Create a model loader utility to fetch facial recognition models from a public CDN or local assets.

### 3. Service Layer
- **src/services/biometrics/recognition.functions.ts**: Server functions for fetching descriptors.
- **src/services/biometrics/processor.ts**: Client-side face detection and comparison logic.

### 4. UI/UX (Terminal)
- **src/routes/terminal.tsx**: Add "Laboratory Mode" toggle (Admin Master only).
- **src/components/biometrics/TerminalCamera.tsx**: Integrate real-time face detection overlays and status messages.
- **Laboratory Display**: Show similarity %, match result, and timestamps for testing purposes.

## Technical Details

- **Detection**: SSD Mobilenet V1 for fast and accurate face detection.
- **Embedding**: 128-float vector generation via face-api's face recognition model.
- **Comparison**: Euclidean distance calculation between the live embedding and the stored profile.
- **Threshold**: Defaulting to 0.6 (Standard for face-api.js), adjustable.

## Safety Measures
- Frames are captured, processed, and discarded.
- No biometric data sent to server for verification.
- No side effects (attendance, billing, status updates).
