# Koshak Credential Manager

![Version](https://img.shields.io/badge/version-1.0.0-orange) ![Android](https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white) ![React](https://img.shields.io/badge/react-18.2.0-61DAFB?logo=react&logoColor=white) ![Capacitor](https://img.shields.io/badge/capacitor-8-119EFF?logo=capacitor&logoColor=white)

Koshak is a local-first credential and 2FA authenticator manager built with React and packaged for Android using Apache Capacitor. It supports encrypted vault storage, TOTP code generation, local security auditing, FIDO2/passkey second-factor enrollment UI, optional biometric unlock, encrypted `.koshak` backups, and Google Drive backup/restore workflows.

## Table of Contents

* [Current Project Status](#current-project-status)
* [Implemented Features](#implemented-features)
* [App Screenshots](#app-screenshots)
* [Technology Stack](#technology-stack)
* [Android Architecture](#android-architecture)
* [Project Structure](#project-structure)
* [Prerequisites](#prerequisites)
* [Installation](#installation)
* [Running the Web App](#running-the-web-app)
* [Building and Signing the Android APK](#building-and-signing-the-android-apk)
* [Available npm Scripts](#available-npm-scripts)
* [Storage, Backup, and Security](#storage-backup-and-security)
* [Testing](#testing)
* [Troubleshooting](#troubleshooting)
* [Contributing](#contributing)
* [License](#license)

## Current Project Status

| Area | Status |
| :--- | :--- |
| React web interface & mobile shell | Implemented |
| Android packaging with Capacitor 8 | Implemented |
| Master-password vault gate & PBKDF2 / AES-256-GCM flow | Implemented |
| Credential CRUD, favorites, archive, and recoverable trash | Implemented |
| Search, category chips, and multi-criteria filters | Implemented |
| TOTP / 2FA code generation & QR scanning | Implemented |
| Local security audit (weak, reused, missing 2FA, aged) | Implemented |
| Biometric unlock & passkey/FIDO2 enrollment UI | Implemented |
| Encrypted `.koshak` JSON export/import & diff preview | Implemented |
| Google Drive encrypted backup upload & restore | Implemented |
| Automated Vitest suite | Implemented |
| GitHub Actions signed release APK & verification | Implemented |
| Remote backend sync | Not in scope (local-first) |

## Implemented Features

### Vault & Credential Management

* Master-password initialization, unlock, migration, auto-lock, and password rotation.
* Create, edit, favorite, archive, soft-delete to Trash, restore, and permanently purge credentials.
* Categories, tag normalization, search, sorting, and filters (favorites, attachments, weak passwords).
* File attachments stored with credentials and shareable/downloadable on device.

### 2FA & Security Audit

* Live 6-digit TOTP authenticator codes inside credential details and the dedicated `2FA` tab.
* Local security audit scoring vault health and flagging weak, reused, missing-2FA, and aged entries.
* Optional biometric unlock and clipboard auto-clear timeouts.

### Backup & Restore

* Encrypted `.koshak` backup export and diff-aware import with passphrase protection.
* Google Drive backup upload and restore modals with safe-area and dismiss handling.

## App Screenshots

### Core Vault & Navigation

| Vault Lock | Vault Home | New Credential |
| :---: | :---: | :---: |
| ![Vault Lock](public/screens/lock.jpg) | ![Vault Home](public/screens/vault.jpg) | ![New Credential](public/screens/add.jpg) |

| Credential Detail | Edit & Password Generator | Authenticator (2FA) |
| :---: | :---: | :---: |
| ![Detail](public/screens/detail.jpg) | ![Edit with Generator](public/screens/edit-generator.jpg) | ![2FA](public/screens/totp.jpg) |

| Security Audit | Trash (Multi-Select) | Settings, Backups & Trash |
| :---: | :---: | :---: |
| ![Audit](public/screens/audit.jpg) | ![Trash Multi-Select](public/screens/trash-multiselect.jpg) | ![Settings](public/screens/settings.jpg) |

### Backup & Restore Modals

| Export Encrypted Backup | Import Backup | Google Drive Backup | Restore from Drive |
| :---: | :---: | :---: | :---: |
| ![Export Backup](public/screens/export-backup.jpg) | ![Import Backup](public/screens/import-backup.jpg) | ![Drive Upload](public/screens/drive-upload.jpg) | ![Drive Restore](public/screens/drive-restore.jpg) |

## Technology Stack

| Area | Technology |
| :--- | :--- |
| UI framework | React 18.2.0 (`react-dom` 18.2.0) |
| Build tool | Vite 7.3.0 |
| Styling | Tailwind CSS 4.1.18 & PostCSS |
| Icons | Lucide React |
| QR & encoding | `jsqr`, `cbor-x` |
| Testing | Vitest 5.1.2, React Testing Library, jsdom |
| Mobile bridge | Capacitor 8 (`@capacitor/core`, `app`, `camera`, `filesystem`, `share`, `android`, `cli`) |
| Native biometrics | `@capgo/capacitor-native-biometric` |
| CI/CD & signing | GitHub Actions, Gradle, `apksigner` |

Koshak is a **local-first React web application wrapped in an Android WebView** via Capacitor.

## Android Architecture

```text
React / JSX interface
        |
        v
Vite build output (dist/)
        |
        v
Capacitor sync (npx cap sync android)
        |
        v
Android WebView / Signed Release APK
```

## Project Structure

```text
koshak-credential-manager/
├── .github/workflows/
├── android/
├── public/screens/
├── src/
│   ├── components/
│   ├── hooks/
│   ├── services/
│   ├── tests/
│   ├── utils/
│   └── App.jsx
├── capacitor.config.json
├── package.json
└── vite.config.js
```

## Prerequisites

* Node.js (22+ recommended for CI parity) and `npm`
* JDK 21 (Temurin) and Android SDK / build-tools for local Gradle builds
* GitHub Actions secrets configured for release signing (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`)

## Installation

```bash
git clone https://github.com/aadhar41/koshak-credential-manager.git
cd koshak-credential-manager
npm ci
```

## Running the Web App

```bash
npm run dev
```

To preview the production bundle locally:

```bash
npm run preview
```

## Building and Signing the Android APK

```bash
npm test
npm run build
npx cap sync android
```

Release APKs are built, signed, and verified with `apksigner` in GitHub Actions on pushes to `main`/`master` or `v*` tags. Keep release keystores out of Git (store backups in your password manager/encrypted archive).

## Available npm Scripts

| Command | Function |
| :--- | :--- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Build production assets into `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |
| `npm test` | Run the Vitest suite once (`vitest run`) |
| `npm run test:watch` | Run Vitest in watch mode (`vitest`) |

## Storage, Backup, and Security

* Vault records are encrypted client-side before persistence; always keep a verified encrypted `.koshak` backup and passphrase before reinstalling or changing signing keys.
* Installing an APK signed with a different keystore requires uninstalling the conflicting build first.

## Testing

```bash
npm test
```

## Troubleshooting

* **Signature verification failed (`META-INF` / unsigned APK):** Confirm all four GitHub Actions signing secrets are populated and passed to the Gradle release task.
* **Upgrade install rejected on Android:** Export and verify your encrypted backup, uninstall the previous build if its signing certificate differs, and install the new APK.
* **Modal/header clipping on Android WebView:** Rebuild `dist/`, run `npx cap sync android`, and verify safe-area bottom padding on modals and bottom navigation.

## Contributing

1. Keep security and feature claims aligned with actual code and tests.
2. Never commit keystores, passwords, or personal exports.
3. Run `npm test` and `npm run build` before pushing.

## License

Declared as `ISC` in [package.json](package.json).