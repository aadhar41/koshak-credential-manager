// 1. React import
import React, { lazy, Suspense, useCallback, useDeferredValue, useEffect, useRef, useState, useMemo } from 'react';
import { generateTotpCode, getTotpTimeRemaining, formatTotpCode, parseTotpSecret, isValidBase32Secret } from './services/crypto/totp';
import { runSecurityAudit } from './services/crypto/securityAudit';
import KoshakLogo from './components/KoshakLogo';
import {
  deleteBiometricVaultKey,
  getBiometricVaultKey,
  isBiometricAvailable,
  isBiometricEnabled,
  setBiometricEnabled as saveBiometricPref,
  saveBiometricVaultKey,
} from './services/auth/biometricAuth';
import { App as CapacitorApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Plus, Search, Key, Mail, User, FileText, Paperclip, Eye, EyeOff, Trash2, ChevronLeft, Save, X, Lock, Download, Upload, Copy, Check, Pencil, Star, Tag, Archive, RotateCcw, SlidersHorizontal, KeyRound, ShieldAlert, ShieldCheck, Settings } from 'lucide-react';
import VaultGate from './components/VaultGate';
import BackupModal from './components/BackupModal';
import PasskeyPanel from './components/PasskeyPanel';
import { useAutoLock, DEFAULT_AUTO_LOCK_MS } from './hooks/useAutoLock';
import { copySensitiveText } from './utils/clipboard';
import { buildImportDiff } from './utils/importDiff';
import { normalizeTag } from './utils/tags';
import {
  getVaultState,
  initializeNewVault,
  migrateLegacyVault,
  unlockStoredVault,
  unlockStoredVaultWithDek,
  saveVaultRecords,
  changeVaultMasterPassword,
} from './services/storage/vaultStorage';

const GoogleDriveModal = lazy(() => import('./components/GoogleDriveModal'));
const PasswordGeneratorPanel = lazy(() => import('./components/PasswordGeneratorPanel'));
const TotpScreen = lazy(() => import('./components/TotpScreen'));
const TotpQrScanner = lazy(() => import('./components/TotpQrScanner'));
const AutofillBridge = registerPlugin('AutofillBridge');

const DEFAULT_CATEGORIES = [
  'Personal',
  'Banking',
  'Work',
  'Social',
  'Government',
  'Shopping',
  'Entertainment',
  'Utilities',
  'Health',
  'Travel',
  'Education',
  'Finance & Investments',
  'Crypto & Web3',
  'Gaming',
  'Real Estate & Home',
  'Insurance',
  'Automotive',
  'Subscriptions',
  'Payment Cards',
  'Identity & IDs',
  'Wi-Fi & Network',
  'Software Licenses',
  'Developer & API Keys',
  'Passkeys & 2FA',
  'Secure Notes',
  'Other',
];

const cleanTag = (tag) => normalizeTag(tag);

const App = ({ kdfIterations, autoLockMs = DEFAULT_AUTO_LOCK_MS }) => {
  const [vaultState, setVaultState] = useState(() => getVaultState());
  const [dek, setDek] = useState(null);
  const [credentials, setCredentials] = useState([]);

  // Navigation & UI State
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [view, setView] = useState('home'); // 'home', 'add', 'detail', 'totp', 'audit', 'settings'
  const [selectedItem, setSelectedItem] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [sortBy, setSortBy] = useState('favorites');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [vaultSection, setVaultSection] = useState('active');
  const [totpCode, setTotpCode] = useState('');
  const [totpRemaining, setTotpRemaining] = useState(30);
  const [totpError, setTotpError] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filterFavorites, setFilterFavorites] = useState(false);
  const [filterHasAttachments, setFilterHasAttachments] = useState(false);
  const [filterWeakPassword, setFilterWeakPassword] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(50);
  const [showPassword, setShowPassword] = useState({});
  const [showPasswordGenerator, setShowPasswordGenerator] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [backupModalMode, setBackupModalMode] = useState(null);
  const [googleDriveModalMode, setGoogleDriveModalMode] = useState(null);
  const [lastBackupTs, setLastBackupTs] = useState(
    () => Number(localStorage.getItem('koshak_last_backup_ts') || 0)
  );
  const [copiedField, setCopiedField] = useState(null);
  const [isExternalActivity, setIsExternalActivity] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [credentialSaving, setCredentialSaving] = useState(false);
  const [settingsTab, setSettingsTab] = useState('general');
  const [biometricPref, setBiometricPref] = useState(() => isBiometricEnabled());
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [autoLockSetting, setAutoLockSetting] = useState(
    () => localStorage.getItem('koshak_autolock_ms') || String(autoLockMs)
  );
  const [clipboardSetting, setClipboardSetting] = useState(
    () => localStorage.getItem('koshak_clipboard_ms') || '30000'
  );
  const [currentMasterPassword, setCurrentMasterPassword] = useState('');
  const [newMasterPassword, setNewMasterPassword] = useState('');
  const [confirmNewMasterPassword, setConfirmNewMasterPassword] = useState('');
  const [passwordRotationBusy, setPasswordRotationBusy] = useState(false);

  const saveQueueRef = useRef(Promise.resolve());

  const [formData, setFormData] = useState({
    title: '',
    username: '',
    email: '',
    password: '',
    notes: '',
    attachments: [],
    category: 'Personal',
    tags: '',
    totpSecret: '',
    isFavorite: false,
  });

  const handleInitializeVault = async (masterPassword) => {
    const result = await initializeNewVault(masterPassword, [], kdfIterations);
    setDek(result.dek);
    setCredentials(result.records);
    setVaultState({ status: 'unlocked' });
    if (Capacitor.isNativePlatform()) {
      await AutofillBridge.syncAutofillIndex({ records: result.records });
    }
  };

  const handleMigrateVault = async (masterPassword) => {
    const result = await migrateLegacyVault(masterPassword, kdfIterations);
    setDek(result.dek);
    setCredentials(result.records);
    setVaultState({ status: 'unlocked' });
    if (Capacitor.isNativePlatform()) {
      await AutofillBridge.syncAutofillIndex({ records: result.records });
    }
  };

  const handleUnlockVault = async (masterPassword) => {
    const result = await unlockStoredVault(masterPassword);
    setDek(result.dek);
    setCredentials(result.records);
    setVaultState({ status: 'unlocked' });
    if (Capacitor.isNativePlatform()) {
      await AutofillBridge.syncAutofillIndex({ records: result.records });
    }
  };

  const lockVault = () => {
    setCopiedField(null);
    setDek(null);
    setCredentials([]);
    setSelectedItem(null);
    setSelectionMode(false);
    setSelectedIds(new Set());
    setShowPassword({});
    setSearchQuery('');
    resetForm();
    setView('home');
    setBackupModalMode(null);
    setGoogleDriveModalMode(null);
    setShowQrScanner(false);
    setVaultState(getVaultState());
    if (Capacitor.isNativePlatform()) {
      AutofillBridge.clearAutofillIndex().catch(() => {});
    }
  };

  useAutoLock({
    isUnlocked: Boolean(dek),
    timeoutMs: Number(autoLockSetting) || autoLockMs,
    onLock: lockVault,
    suspendBackgroundLock: isExternalActivity,
  });

  useEffect(() => {
    if (!isExternalActivity) return undefined;
    const resumeLock = () => {
      setTimeout(() => setIsExternalActivity(false), 800);
    };
    window.addEventListener('focus', resumeLock);
    return () => window.removeEventListener('focus', resumeLock);
  }, [isExternalActivity]);

  useEffect(() => {
    if (!dek) return;
    const last = Number(localStorage.getItem('koshak_last_backup_ts') || 0);
    setLastBackupTs(last);
  }, [dek]);

  const handleCopyField = async (fieldKey, textValue, autoClearMs = Number(clipboardSetting)) => {
    try {
      await copySensitiveText(textValue, autoClearMs);
      setCopiedField(fieldKey);
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 2000);
      if (selectedItem?.id) {
        const now = Date.now();
        const nextRecords = credentials.map((item) =>
          item.id === selectedItem.id
            ? {
                ...item,
                useCount: Number(item.useCount || 0) + 1,
                lastUsedAtTs: now,
              }
            : item
        );
        await persistRecords(nextRecords);
        setSelectedItem(nextRecords.find((item) => item.id === selectedItem.id) || selectedItem);
      }
    } catch {
      // Clipboard unavailable
    }
  };

  const persistRecords = async (nextRecords) => {
    if (!dek) return false;
    const write = saveQueueRef.current.then(() => saveVaultRecords(nextRecords, dek));
    saveQueueRef.current = write.catch(() => {});
    await write;
    setCredentials(nextRecords);
    if (Capacitor.isNativePlatform()) {
      await AutofillBridge.syncAutofillIndex({ records: nextRecords });
    }
    return true;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSaveError('');
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const newAttachment = {
          name: file.name,
          size: (file.size / 1024).toFixed(1) + ' KB',
          type: file.type,
          id: Math.random().toString(36).substr(2, 9),
          url: event.target.result,
        };
        setFormData((prev) => ({
          ...prev,
          attachments: [...prev.attachments, newAttachment],
        }));
      };
      reader.readAsDataURL(file);
    });
  };

  const downloadFile = async (file) => {
    const safeName = String(file.name || 'koshak-attachment').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    if (Capacitor.isNativePlatform()) {
      setIsExternalActivity(true);
      try {
        const dataUrlMatch = String(file.url || '').match(/^data:[^;]+;base64,(.+)$/);
        if (!dataUrlMatch) {
          throw new Error('Attachment is not a readable base64 data URL.');
        }
        await Filesystem.writeFile({
          path: safeName,
          data: dataUrlMatch[1],
          directory: Directory.Cache,
        });
        const { uri } = await Filesystem.getUri({
          path: safeName,
          directory: Directory.Cache,
        });
        const shareSupport =
          typeof Share?.canShare === 'function' ? await Share.canShare() : { value: true };
        if (!shareSupport.value) {
          throw new Error('Sharing files is not supported on this device.');
        }
        await Share.share({
          files: [uri],
          title: safeName,
          dialogTitle: 'Save or share attachment',
        });
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : 'Unable to save attachment.');
      } finally {
        setIsExternalActivity(false);
      }
      return;
    }

    try {
      const link = document.createElement('a');
      link.href = file.url;
      link.download = safeName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        document.body.removeChild(link);
      }, 5000);
    } catch (err) {
      window.alert('Download failed: ' + err.message);
    }
  };

  const removeAttachment = (id) => {
    setFormData((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((a) => a.id !== id),
    }));
  };

  const startEditCredential = (item) => {
    setSaveError('');
    setEditingId(item.id);
    setFormData({
      title: item.title || '',
      username: item.username || '',
      email: item.email || '',
      password: item.password || '',
      notes: item.notes || '',
      attachments: Array.isArray(item.attachments) ? item.attachments : [],
      isFavorite: Boolean(item.isFavorite),
      category: item.category || 'Personal',
      tags: Array.isArray(item.tags) ? item.tags.map(cleanTag).filter(Boolean).join(', ') : (item.tags || ''),
      totpSecret: item.totpSecret || '',
    });
    setView('add');
  };

  const toggleFavorite = async (id, e) => {
    if (e) e.stopPropagation();
    const now = Date.now();
    const nextRecords = credentials.map((c) =>
      c.id === id
        ? { ...c, isFavorite: !c.isFavorite, updatedAt: new Date(now).toLocaleDateString(), updatedAtTs: now }
        : c
    );
    const saved = await persistRecords(nextRecords);
    if (saved && selectedItem?.id === id) {
      setSelectedItem(nextRecords.find((c) => c.id === id) || null);
    }
  };

  const openCredential = async (item) => {
    const now = Date.now();
    const nextRecords = credentials.map((credential) =>
      credential.id === item.id
        ? {
            ...credential,
            useCount: Number(credential.useCount || 0) + 1,
            lastUsedAtTs: now,
          }
        : credential
    );
    setCredentials(nextRecords);
    setSelectedItem(nextRecords.find((credential) => credential.id === item.id) || item);
    setView('detail');
    await persistRecords(nextRecords);
  };

  const saveCredential = async (event) => {
    event.preventDefault();

    if (credentialSaving) return;

    if (!formData.title?.trim()) {
      setSaveError('Please enter a title before saving.');
      return;
    }

    if (formData.totpSecret?.trim() && !isValidBase32Secret(formData.totpSecret)) {
      setSaveError('Enter a valid Base32 TOTP secret or otpauth://totp URI.');
      return;
    }

    if (!dek) {
      setSaveError('The vault is locked. Unlock it before saving credentials.');
      return;
    }

    setCredentialSaving(true);
    try {
      const now = Date.now();
      const formattedDate = new Date(now).toLocaleDateString();
      const normalizedTags = Array.from(
        new Set(
          (Array.isArray(formData.tags)
            ? formData.tags
            : String(formData.tags || '').split(','))
            .map(cleanTag)
            .filter(Boolean)
        )
      );
      const entryCategory = formData.category || 'Personal';
      const normalizedTotp = parseTotpSecret(formData.totpSecret || '');

      if (editingId !== null) {
        const nextRecords = credentials.map((item) =>
          item.id === editingId
            ? {
                ...item,
                ...formData,
                title: formData.title.trim(),
                category: entryCategory,
                tags: normalizedTags,
                totpSecret: normalizedTotp,
                updatedAt: formattedDate,
                updatedAtTs: now,
              }
            : item
        );
        const saved = await persistRecords(nextRecords);
        if (!saved) throw new Error('The credential could not be saved to the vault.');
        const updated = nextRecords.find((item) => item.id === editingId) || null;
        setSelectedItem(updated);
        resetForm();
        setView(updated ? 'detail' : 'home');
        return;
      }

      const newEntry = {
        ...formData,
        title: formData.title.trim(),
        category: entryCategory,
        tags: normalizedTags,
        totpSecret: normalizedTotp,
        isFavorite: Boolean(formData.isFavorite),
        id: now,
        createdAt: formattedDate,
        createdAtTs: now,
        updatedAt: formattedDate,
        updatedAtTs: now,
      };

      const saved = await persistRecords([newEntry, ...credentials]);
      if (!saved) throw new Error('The credential could not be saved to the vault.');
      setSearchQuery('');
      resetForm();
      setView('home');
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? `Unable to save credential: ${error.message}`
          : 'Unable to save credential. Please try again.'
      );
    } finally {
      setCredentialSaving(false);
    }
  };

  const deleteCredential = async (id) => {
    const target = credentials.find((c) => c.id === id);
    if (!target) return;
    const now = Date.now();
    if (target.isTrashed) {
      await persistRecords(credentials.filter((c) => c.id !== id));
    } else {
      const nextRecords = credentials.map((c) =>
        c.id === id
          ? {
              ...c,
              isTrashed: true,
              isArchived: false,
              trashedAt: new Date(now).toLocaleDateString(),
              trashedAtTs: now,
              updatedAt: new Date(now).toLocaleDateString(),
              updatedAtTs: now,
            }
          : c
      );
      await persistRecords(nextRecords);
    }
    if (selectedItem?.id === id) {
      setSelectedItem(null);
      setView('home');
    }
  };

  const toggleArchiveCredential = async (id, e) => {
    if (e) e.stopPropagation();
    const now = Date.now();
    const nextRecords = credentials.map((c) =>
      c.id === id
        ? {
            ...c,
            isArchived: !c.isArchived,
            isTrashed: false,
            updatedAt: new Date(now).toLocaleDateString(),
            updatedAtTs: now,
          }
        : c
    );
    const saved = await persistRecords(nextRecords);
    if (saved && selectedItem?.id === id) {
      setSelectedItem(nextRecords.find((c) => c.id === id) || null);
      setView('home');
    }
  };

  const restoreCredential = async (id, e) => {
    if (e) e.stopPropagation();
    const now = Date.now();
    const nextRecords = credentials.map((c) =>
      c.id === id
        ? {
            ...c,
            isTrashed: false,
            isArchived: false,
            trashedAt: null,
            trashedAtTs: null,
            updatedAt: new Date(now).toLocaleDateString(),
            updatedAtTs: now,
          }
        : c
    );
    const saved = await persistRecords(nextRecords);
    if (saved && selectedItem?.id === id) {
      setSelectedItem(nextRecords.find((c) => c.id === id) || null);
      setView('home');
    }
  };

  const toggleSelection = (id) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    const filteredIds = filteredCredentials.map((item) => item.id);
    const allSelected = filteredIds.every((id) => selectedIds.has(id));
    setSelectedIds((previous) => {
      const next = new Set(previous);
      filteredIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const bulkUpdateSelected = async (action) => {
    if (selectedIds.size === 0) return;
    if (action === 'purge' && !window.confirm(`Permanently delete ${selectedIds.size} selected credential(s)?`)) {
      return;
    }
    setBulkBusy(true);
    try {
      const now = Date.now();
      const ids = new Set(selectedIds);
      let nextRecords;
      if (action === 'purge') {
        nextRecords = credentials.filter((item) => !ids.has(item.id));
      } else {
        nextRecords = credentials.map((item) => {
          if (!ids.has(item.id)) return item;
          if (action === 'archive') {
            return { ...item, isArchived: true, isTrashed: false, updatedAtTs: now };
          }
          if (action === 'unarchive') {
            return { ...item, isArchived: false, updatedAtTs: now };
          }
          if (action === 'trash') {
            return {
              ...item,
              isTrashed: true,
              isArchived: false,
              trashedAt: new Date(now).toLocaleDateString(),
              trashedAtTs: now,
              updatedAtTs: now,
            };
          }
          return {
            ...item,
            isTrashed: false,
            isArchived: false,
            trashedAt: null,
            trashedAtTs: null,
            updatedAtTs: now,
          };
        });
      }
      await persistRecords(nextRecords);
      setSelectedIds(new Set());
      setSelectionMode(false);
    } finally {
      setBulkBusy(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setShowPasswordGenerator(false);
    setSaveError('');
    setFormData({
      title: '',
      username: '',
      email: '',
      password: '',
      notes: '',
      attachments: [],
      category: 'Personal',
      tags: '',
      totpSecret: '',
      isFavorite: false,
    });
  };

  const togglePasswordVisibility = (id) => {
    setShowPassword((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleImportPreview = useCallback(
    (importedRecords) => buildImportDiff(importedRecords, credentials),
    [credentials]
  );

  const handleMergedImport = async (importedRecords, backupPassword = '') => {
    const recordsById = new Map(credentials.map((item) => [item.id, item]));
    const importedIds = [];

    importedRecords.forEach((item, index) => {
      const normalized = {
        ...item,
        id: item.id ?? Date.now() + index,
        createdAt: item.createdAt || new Date().toLocaleDateString(),
        attachments: Array.isArray(item.attachments) ? item.attachments : [],
        tags: Array.isArray(item.tags) ? item.tags.map(cleanTag).filter(Boolean) : [],
      };

      const existing = recordsById.get(normalized.id);

      if (!existing) {
        recordsById.set(normalized.id, normalized);
        importedIds.push(normalized.id);
        return;
      }

      if (existing.title === normalized.title) {
        if (Number(normalized.updatedAtTs) > Number(existing.updatedAtTs)) {
          recordsById.set(normalized.id, normalized);
        }
        return;
      }

      let replacementId = Date.now() + index;
      while (recordsById.has(replacementId)) {
        replacementId += 1;
      }
      normalized.id = replacementId;
      recordsById.set(replacementId, normalized);
      importedIds.push(replacementId);
    });

    const mergedRecords = [
      ...importedIds.map((id) => recordsById.get(id)),
      ...credentials.map((item) => recordsById.get(item.id) || item),
    ];
    if (!dek) {
      if (backupPassword.length < 8) {
        throw new Error('A backup passphrase is required to create a new vault from an encrypted backup.');
      }
      const initialized = await initializeNewVault(backupPassword, mergedRecords, kdfIterations);
      setDek(initialized.dek);
      setCredentials(initialized.records);
      setVaultState({ status: 'unlocked' });
      if (Capacitor.isNativePlatform()) {
        await AutofillBridge.syncAutofillIndex({ records: initialized.records });
      }
      return;
    }

    const saved = await persistRecords(mergedRecords);
    if (!saved) {
      throw new Error('The vault was locked before the backup could be imported.');
    }
    const now = Date.now();
    localStorage.setItem('koshak_last_backup_ts', String(now));
    setLastBackupTs(now);
  };

  const handleBackupCompleted = () => {
    const now = Date.now();
    localStorage.setItem('koshak_last_backup_ts', String(now));
    setLastBackupTs(now);
  };

  const handleBiometricUnlock = async () => {
    if (!(await isBiometricAvailable())) {
      throw new Error('Biometric authentication is not available on this device. Please use your Master Password.');
    }

    const biometricDek = await getBiometricVaultKey();
    const result = await unlockStoredVaultWithDek(biometricDek);
    setDek(result.dek);
    setCredentials(result.records);
    setVaultState({ status: 'unlocked' });
    if (Capacitor.isNativePlatform()) {
      await AutofillBridge.syncAutofillIndex({ records: result.records });
    }
  };

  const handleChangeMasterPassword = async (e) => {
    e.preventDefault();
    setSettingsError('');
    if (currentMasterPassword.length < 8 || newMasterPassword.length < 8) {
      setSettingsError('Current and new Master Passwords must both be at least 8 characters.');
      return;
    }
    if (newMasterPassword !== confirmNewMasterPassword) {
      setSettingsError('New Master Password confirmation does not match.');
      return;
    }
    setPasswordRotationBusy(true);
    try {
      const result = await changeVaultMasterPassword(
        currentMasterPassword,
        newMasterPassword,
        kdfIterations
      );
      setDek(result.dek);
      setCredentials(result.records);
      if (Capacitor.isNativePlatform()) {
        await AutofillBridge.syncAutofillIndex({ records: result.records });
      }
      setCurrentMasterPassword('');
      setNewMasterPassword('');
      setConfirmNewMasterPassword('');
      setSettingsError('');
    } catch (error) {
      setSettingsError(
        error instanceof Error ? error.message : 'Unable to change the Master Password.'
      );
    } finally {
      setPasswordRotationBusy(false);
    }
  };

  useEffect(() => {
    let listener;
    const setupBack = async () => {
      try {
        listener = await CapacitorApp.addListener('backButton', () => {
          if (view === 'detail' || view === 'add' || view === 'totp' || view === 'audit' || view === 'settings') {
            setView('home');
          } else {
            CapacitorApp.minimizeApp();
          }
        });
      } catch {
        // Not running in native Capacitor shell
      }
    };
    setupBack();
    return () => {
      if (listener && typeof listener.remove === 'function') listener.remove();
    };
  }, [view]);

  const toggleBiometricPref = async () => {
    const next = !biometricPref;
    setSettingsError('');
    setBiometricBusy(true);

    try {
      if (next) {
        if (!dek) throw new Error('Unlock the vault before enabling biometric access.');
        if (!(await isBiometricAvailable())) {
          throw new Error('Biometric authentication is not available on this device.');
        }
        await saveBiometricVaultKey(dek);
      } else {
        await deleteBiometricVaultKey();
      }

      saveBiometricPref(next);
      setBiometricPref(next);
    } catch (error) {
      setSettingsError(
        error instanceof Error
          ? error.message
          : 'Unable to update biometric unlock. Please try again.'
      );
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleAutoLockChange = (val) => {
    setAutoLockSetting(val);
    localStorage.setItem('koshak_autolock_ms', val);
  };

  const handleClipboardChange = (val) => {
    setClipboardSetting(val);
    localStorage.setItem('koshak_clipboard_ms', val);
  };

  const auditReport = useMemo(() => runSecurityAudit(credentials), [credentials]);
  const protected2faCount = useMemo(
    () => credentials.filter((c) => !c.isTrashed && !c.isArchived && c.totpSecret).length,
    [credentials]
  );

  const sectionCounts = useMemo(() => ({
    active: credentials.filter((c) => !c.isArchived && !c.isTrashed).length,
    archive: credentials.filter((c) => c.isArchived && !c.isTrashed).length,
    trash: credentials.filter((c) => c.isTrashed).length,
  }), [credentials]);

  useEffect(() => {
    if (view !== 'detail' || !selectedItem?.totpSecret) {
      setTotpCode('');
      setTotpError('');
      return;
    }
    if (!isValidBase32Secret(selectedItem.totpSecret)) {
      setTotpCode('');
      setTotpError('This credential has an invalid TOTP secret.');
      return;
    }
    let active = true;
    const refresh = async () => {
      try {
        const code = await generateTotpCode(selectedItem.totpSecret);
        if (active) {
          setTotpCode(code);
          setTotpRemaining(getTotpTimeRemaining(30));
          setTotpError('');
        }
      } catch {
        if (active) {
          setTotpCode('');
          setTotpError('Unable to generate an authenticator code on this device.');
        }
      }
    };
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [view, selectedItem?.id, selectedItem?.totpSecret]);

  const filteredCredentials = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const filtered = credentials.filter((item) => {
      if (vaultSection === 'active' && (item.isArchived || item.isTrashed)) return false;
      if (vaultSection === 'archive' && (!item.isArchived || item.isTrashed)) return false;
      if (vaultSection === 'trash' && !item.isTrashed) return false;
      const matchesCategory =
        selectedCategory === 'All' || (item.category || 'Personal') === selectedCategory;
      if (!matchesCategory) return false;
      if (filterFavorites && !item.isFavorite) return false;
      if (filterHasAttachments && !(Array.isArray(item.attachments) && item.attachments.length > 0)) return false;
      if (filterWeakPassword) {
        const pwd = item.password || '';
        const isWeak =
          pwd.length < 12 ||
          !/[A-Z]/.test(pwd) ||
          !/[a-z]/.test(pwd) ||
          !/[0-9]/.test(pwd);
        if (!isWeak) return false;
      }
      if (!q) return true;
      const tagText = Array.isArray(item.tags) ? item.tags.map(cleanTag).join(' ') : cleanTag(item.tags);
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.username || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        tagText.toLowerCase().includes(q)
      );
    });

    const getCreatedTs = (item) => item.createdAtTs ?? (typeof item.id === 'number' ? item.id : 0);
    const getUpdatedTs = (item) => item.updatedAtTs ?? getCreatedTs(item);

    return [...filtered].sort((a, b) => {
      if (sortBy === 'frequent') {
        const useDiff = Number(b.useCount || 0) - Number(a.useCount || 0);
        if (useDiff !== 0) return useDiff;
        return getUpdatedTs(b) - getUpdatedTs(a);
      }
      if (sortBy === 'favorites') {
        const favDiff = Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite));
        if (favDiff !== 0) return favDiff;
        return getUpdatedTs(b) - getUpdatedTs(a);
      }
      if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' });
      }
      if (sortBy === 'updated') {
        return getUpdatedTs(b) - getUpdatedTs(a);
      }
      return getCreatedTs(b) - getCreatedTs(a);
    });
  }, [credentials, deferredSearchQuery, sortBy, selectedCategory, vaultSection, filterFavorites, filterHasAttachments, filterWeakPassword]);

  const visibleCredentials = useMemo(
    () => filteredCredentials.slice(0, visibleLimit),
    [filteredCredentials, visibleLimit]
  );

  const activeFilterCount =
    Number(filterFavorites) +
    Number(filterHasAttachments) +
    Number(filterWeakPassword) +
    Number(selectedCategory !== 'All');

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setFilterFavorites(false);
    setFilterHasAttachments(false);
    setFilterWeakPassword(false);
  };

  const renderHome = () => (
    <div className="flex flex-col min-h-full bg-slate-50 pb-28">
      <header className="p-5 pt-[calc(1.25rem+env(safe-area-inset-top))] bg-[#0E1726] text-white rounded-b-3xl shadow-md">
        {selectionMode ? (
          <div className="flex items-center justify-between gap-2 mb-4">
            <button
              type="button"
              onClick={() => {
                setSelectionMode(false);
                setSelectedIds(new Set());
              }}
              className="rounded-lg border border-white/25 px-3 py-1.5 text-xs font-bold text-[#EFE0B9] hover:bg-white/10"
            >
              Cancel
            </button>
            <span className="text-sm font-bold text-white">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={selectAllFiltered}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-[#EFE0B9] hover:bg-white/20"
            >
              {filteredCredentials.length > 0 &&
              filteredCredentials.every((item) => selectedIds.has(item.id))
                ? 'Clear all'
                : 'Select all'}
            </button>
          </div>
        ) : (
          <div className="flex justify-between items-center gap-2 mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <KoshakLogo size={32} />
              <h1 className="text-lg font-bold tracking-tight text-[#EFE0B9] truncate">Koshak</h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode(true);
                  setSelectedIds(new Set());
                }}
                className="rounded-lg border border-white/25 px-2.5 py-1.5 text-[11px] font-bold text-[#EFE0B9] hover:bg-white/10"
              >
                Select
              </button>
              <button
                type="button"
                aria-label="Open security audit"
                onClick={() => setView('audit')}
                className="p-2 text-slate-300 hover:bg-white/10 rounded-lg transition-colors relative"
                title="Security Audit"
              >
                <ShieldAlert size={18} />
                {(auditReport.weak.length > 0 || auditReport.reused.length > 0) && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-[#0E1726]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setBackupModalMode('export')}
                className="p-2 text-slate-300 hover:bg-white/10 rounded-lg transition-colors"
                title="Export Encrypted Backup"
              >
                <Download size={18} />
              </button>
              <button
                type="button"
                onClick={() => setBackupModalMode('import')}
                className="p-2 text-slate-300 hover:bg-white/10 rounded-lg transition-colors"
                title="Import Backup"
              >
                <Upload size={18} />
              </button>
              <button
                type="button"
                onClick={lockVault}
                title="Lock Vault"
                className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-[#EFE0B9] text-[#0E1726] hover:bg-[#D6BA82] transition-colors flex items-center gap-1"
              >
                <Lock size={12} />
                <span>Lock</span>
              </button>
            </div>
          </div>
        )}

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2 shadow-sm mb-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Backup Reminder</p>
          <p className="text-xs text-slate-700">
            {lastBackupTs
              ? `Last encrypted backup: ${new Date(lastBackupTs).toLocaleString()}`
              : 'No encrypted backup recorded yet.'}
          </p>
          <button
            type="button"
            onClick={() => setBackupModalMode('export')}
            className="w-full rounded-xl bg-[#0E1726] px-3 py-2.5 text-xs font-bold text-[#EFE0B9]"
          >
            Export a fresh backup
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={18} />
            <input
              type="text"
              placeholder="Search credentials, tags..."
              className="w-full pl-10 pr-4 py-2 bg-white text-slate-900 placeholder:text-slate-500 rounded-xl focus:ring-2 focus:ring-[#D6BA82] transition-all outline-none text-sm"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            aria-label="Toggle advanced filters"
            onClick={() => setShowFilters((v) => !v)}
            className={`p-2 rounded-xl border transition-colors relative ${
              showFilters || activeFilterCount > 0
                ? 'bg-[#EFE0B9] border-[#D6BA82] text-[#0E1726]'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            }`}
          >
            <SlidersHorizontal size={18} />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-[#0E1726] text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="flex flex-wrap items-center gap-2 pt-3">
            <button
              type="button"
              onClick={() => setFilterFavorites((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                filterFavorites ? 'bg-amber-400 text-[#0E1726]' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Favorites Only
            </button>
            <button
              type="button"
              onClick={() => setFilterHasAttachments((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                filterHasAttachments ? 'bg-amber-400 text-[#0E1726]' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Has Attachments
            </button>
            <button
              type="button"
              onClick={() => setFilterWeakPassword((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                filterWeakPassword ? 'bg-red-600 text-white' : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              Weak Passwords
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold text-slate-300 hover:text-white"
              >
                <X size={12} />
                Clear Filters
              </button>
            )}
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto no-scrollbar pt-3 pb-1 pr-4">
          {['All', ...DEFAULT_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#D6BA82] text-[#0E1726] shadow-sm'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </header>

      <section
        aria-label="Vault Overview"
        data-testid="home-summary-strip"
        className="mx-4 mt-3 rounded-2xl border border-[var(--koshak-gold-500)]/30 bg-[var(--koshak-navy-900)] px-4 py-3 text-white shadow-sm"
      >
        <h2 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--koshak-gold-300)]">
          Vault Overview
        </h2>
        <div className="grid grid-cols-3 divide-x divide-white/10 text-center">
          <p className="text-xs font-semibold">{sectionCounts.active} active</p>
          <p className="text-xs font-semibold">{protected2faCount} with 2FA</p>
          <p className="text-xs font-semibold">Health {auditReport.score}%</p>
        </div>
      </section>

      <main className="flex-1 p-4 space-y-3">
        {credentials.length > 0 && (
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              {filteredCredentials.length} {filteredCredentials.length === 1 ? 'Item' : 'Items'}
            </span>
            <select
              aria-label="Sort credentials"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 outline-none focus:ring-2 focus:ring-[#D6BA82]"
            >
              <option value="favorites">Favorites First</option>
              <option value="frequent">Mostly Used</option>
              <option value="title">Title (A–Z)</option>
              <option value="updated">Recently Updated</option>
              <option value="created">Newest Created</option>
            </select>
          </div>
        )}

        {selectionMode && filteredCredentials.length > 0 && (
          <div
            className="fixed left-3 right-3 z-40 mx-auto max-w-md rounded-2xl bg-[#0E1726] px-4 py-3 text-white shadow-xl border border-[#D6BA82]/30"
            style={{ bottom: 'calc(84px + env(safe-area-inset-bottom, 16px))' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold shrink-0">{selectedIds.size} selected</span>
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={selectAllFiltered}
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[10px] font-bold"
                >
                  {filteredCredentials.every((item) => selectedIds.has(item.id)) ? 'Clear all' : 'Select all'}
                </button>
                {vaultSection === 'active' && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('archive')}
                      className="rounded-lg bg-[#D6BA82] px-2.5 py-1.5 text-[10px] font-bold text-[#0E1726] disabled:opacity-40"
                    >
                      Archive
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('trash')}
                      className="rounded-lg bg-red-500 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      Trash
                    </button>
                  </>
                )}
                {vaultSection === 'archive' && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('unarchive')}
                      className="rounded-lg bg-[#D6BA82] px-2.5 py-1.5 text-[10px] font-bold text-[#0E1726] disabled:opacity-40"
                    >
                      Unarchive
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('trash')}
                      className="rounded-lg bg-red-500 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      Trash
                    </button>
                  </>
                )}
                {vaultSection === 'trash' && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('restore')}
                      className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy || selectedIds.size === 0}
                      onClick={() => bulkUpdateSelected('purge')}
                      className="rounded-lg bg-red-500 px-2.5 py-1.5 text-[10px] font-bold text-white disabled:opacity-40"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {filteredCredentials.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-slate-400">
            <Lock size={48} className="mb-3 opacity-20" />
            <p className="text-sm">No credentials found</p>
            {(activeFilterCount > 0 || searchQuery.trim()) && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-3 px-4 py-1.5 rounded-full text-xs font-semibold bg-amber-50 text-[#0E1726] hover:bg-amber-100"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {visibleCredentials.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  if (selectionMode) toggleSelection(item.id);
                  else openCredential(item);
                }}
                className="p-4 bg-white rounded-2xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow cursor-pointer flex items-center gap-4"
              >
                {selectionMode && (
                  <input
                    type="checkbox"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleSelection(item.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-4 w-4 shrink-0 accent-[#D6BA82]"
                    aria-label={`Select ${item.title}`}
                  />
                )}
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center text-[#B39256]">
                  <Key size={20} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-slate-900 truncate">{item.title}</h3>
                  <p className="text-xs text-slate-500 truncate">{item.username || item.email}</p>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {item.category || 'Personal'}
                    </span>
                    {item.totpSecret && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        2FA
                      </span>
                    )}
                    {Array.isArray(item.tags) &&
                      item.tags.slice(0, 2).map((tag) => {
                        const label = cleanTag(tag);
                        return label ? (
                          <span
                            key={label}
                            className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-[#8C6D34]"
                          >
                            #{label}
                          </span>
                        ) : null;
                      })}
                  </div>
                </div>
                {item.attachments?.length > 0 && <Paperclip size={14} className="text-slate-400" />}
                <button
                  type="button"
                  aria-label={item.isFavorite ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
                  onClick={(e) => toggleFavorite(item.id, e)}
                  className={`p-1.5 rounded-full transition-colors ${
                    item.isFavorite ? 'text-amber-500 bg-amber-50' : 'text-slate-300 hover:text-amber-400'
                  }`}
                >
                  <Star size={16} className={item.isFavorite ? 'fill-amber-400' : ''} />
                </button>
              </div>
            ))}
            {filteredCredentials.length > visibleCredentials.length && (
              <button
                type="button"
                onClick={() => setVisibleLimit((limit) => limit + 50)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-bold text-slate-600"
              >
                Show more ({filteredCredentials.length - visibleCredentials.length} remaining)
              </button>
            )}
          </>
        )}
      </main>

      {!selectionMode && vaultSection === 'active' && (
        <button
          type="button"
          aria-label="Add credential"
          onClick={() => {
            resetForm();
            setView('add');
          }}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-6 w-14 h-14 koshak-gold-btn rounded-full shadow-lg flex items-center justify-center transition-transform active:scale-95 z-40 ring-4 ring-white"
        >
          <Plus size={28} />
        </button>
      )}
    </div>
  );

  const renderAdd = () => (
    <div className="relative flex h-full min-h-0 flex-col bg-slate-50">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(1rem+env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={() => {
            resetForm();
            setView(selectedItem && editingId ? 'detail' : 'home');
          }}
          aria-label="Back to vault"
          className="rounded-full p-2 text-slate-600 transition-colors hover:bg-slate-100"
        >
          <ChevronLeft />
        </button>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-[#0E1726]">
            {editingId !== null ? 'Edit Credential' : 'New Credential'}
          </h2>
          <p className="text-xs text-slate-500">Save your account details securely</p>
        </div>
      </header>

      <form aria-label="Credential details" onSubmit={saveCredential} className="flex min-h-0 flex-1 flex-col">
        <main className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-5 pb-5 pt-4">
          <div className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="credential-title" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Title <span className="text-red-600">*</span>
              </label>
              <input
                id="credential-title"
                name="title"
                value={formData.title}
                onChange={handleInputChange}
                aria-required="true"
                autoComplete="off"
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                placeholder="e.g. Google Account, Netflix"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="credential-category" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Category
                </label>
                <select
                  id="credential-category"
                  name="category"
                  value={formData.category || 'Personal'}
                  onChange={handleInputChange}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                >
                  {DEFAULT_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="credential-tags" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Tags
                </label>
                <input
                  id="credential-tags"
                  name="tags"
                  value={Array.isArray(formData.tags) ? formData.tags.join(', ') : formData.tags || ''}
                  onChange={handleInputChange}
                  placeholder="e.g. upi, 2fa"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="credential-username" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Username
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    id="credential-username"
                    name="username"
                    value={formData.username}
                    onChange={handleInputChange}
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="credential-email" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    id="credential-email"
                    name="email"
                    type="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    autoComplete="email"
                    className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="credential-password" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  id="credential-password"
                  name="password"
                  type={showPassword['new'] ? 'text' : 'password'}
                  value={formData.password}
                  onChange={handleInputChange}
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-12 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                />
                <button
                  type="button"
                  aria-label={showPassword['new'] ? 'Hide credential password' : 'Show credential password'}
                  onClick={() => togglePasswordVisibility('new')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#0E1726]"
                >
                  {showPassword['new'] ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordGenerator((current) => !current)}
                className="mt-2 text-[11px] font-bold text-[#0E1726] hover:text-[#B39256]"
              >
                {showPasswordGenerator ? 'Hide password generator' : 'Generate a secure password'}
              </button>
              {showPasswordGenerator && (
                <Suspense fallback={<p className="text-xs text-slate-400">Loading generator...</p>}>
                  <PasswordGeneratorPanel
                    currentPassword={formData.password}
                    onApplyPassword={(password) => setFormData((prev) => ({ ...prev, password }))}
                  />
                </Suspense>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="credential-totp" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                2FA / TOTP Secret <span className="normal-case tracking-normal text-slate-400">(optional)</span>
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  id="credential-totp"
                  name="totpSecret"
                  value={formData.totpSecret || ''}
                  onChange={handleInputChange}
                  placeholder="Base32 key or otpauth://totp/..."
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 font-mono text-sm text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                />
              </div>
              {formData.totpSecret && !isValidBase32Secret(formData.totpSecret) && (
                <p className="text-[11px] text-amber-600 font-medium">
                  Enter a valid Base32 secret or otpauth://totp URI.
                </p>
              )}
              <button
                type="button"
                onClick={() => setShowQrScanner(true)}
                className="mt-2 text-[11px] font-bold text-[#0E1726] hover:text-[#B39256]"
              >
                Scan TOTP QR
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="credential-notes" className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Secure notes
              </label>
              <textarea
                id="credential-notes"
                name="notes"
                value={formData.notes}
                onChange={handleInputChange}
                className="min-h-24 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none focus:border-[#B39256] focus:ring-2 focus:ring-[#D6BA82]/30"
                placeholder="Recovery codes, security questions..."
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Attachments</p>
              <div className="flex flex-col gap-3">
                {formData.attachments.map((file) => (
                  <div
                    key={file.id}
                    className="group relative px-4 py-3 bg-indigo-50 border border-indigo-100 rounded-xl flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <Paperclip size={16} className="text-indigo-500" />
                      <span className="text-sm text-indigo-700 font-medium truncate max-w-[200px]">
                        {file.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => removeAttachment(file.id)}
                      className="p-1 text-indigo-300 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>
                ))}
                <label
                  onPointerDown={() => setIsExternalActivity(true)}
                  onClick={() => setIsExternalActivity(true)}
                  className="mt-2 flex cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-4 text-slate-500 transition-colors hover:border-[#B39256] hover:text-[#0E1726]"
                >
                  <Plus size={20} />
                  <span className="text-sm font-semibold">Upload File</span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onClick={() => setIsExternalActivity(true)}
                    onChange={(e) => {
                      handleFileUpload(e);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </main>

        <div className="shrink-0 border-t border-slate-200 bg-white px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3">
          {saveError && (
            <p role="alert" className="mb-2 text-center text-xs font-medium text-red-700">
              {saveError}
            </p>
          )}
          <button
            type="submit"
            disabled={credentialSaving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E1726] py-3.5 font-bold text-[#EFE0B9] shadow-md transition-transform active:scale-[0.99] disabled:cursor-wait disabled:opacity-60"
          >
            <Save size={20} />
            {credentialSaving
              ? 'Saving securely...'
              : editingId !== null
                ? 'Update Credential'
                : 'Save Credential'}
          </button>
        </div>
      </form>
    </div>
  );

  const renderDetail = () => (
    <div className="flex flex-col h-full w-full max-w-full overflow-x-hidden bg-slate-50">
      <header className="px-3 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] bg-white border-b flex items-center justify-between gap-2 sticky top-0 z-10">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setView('home')}
            aria-label="Back to vault"
            className="w-10 h-10 shrink-0 flex items-center justify-center hover:bg-slate-100 active:scale-95 rounded-full text-slate-700 transition"
          >
            <ChevronLeft size={20} />
          </button>
          <h2 className="text-base font-bold text-[#0E1726] truncate min-w-0">
            {selectedItem.title}
          </h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={selectedItem.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => toggleFavorite(selectedItem.id)}
            className={`w-10 h-10 flex items-center justify-center rounded-full transition active:scale-95 ${
              selectedItem.isFavorite ? 'text-amber-500 bg-amber-50' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            <Star size={19} className={selectedItem.isFavorite ? 'fill-amber-400' : ''} />
          </button>

          {!selectedItem.isTrashed && (
            <button
              type="button"
              aria-label={selectedItem.isArchived ? 'Unarchive credential' : 'Archive credential'}
              onClick={() => toggleArchiveCredential(selectedItem.id)}
              className={`w-10 h-10 flex items-center justify-center rounded-full transition active:scale-95 ${
                selectedItem.isArchived ? 'text-[#B39256] bg-amber-50' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Archive size={18} />
            </button>
          )}

          {selectedItem.isTrashed ? (
            <button
              type="button"
              aria-label="Restore credential"
              onClick={() => restoreCredential(selectedItem.id)}
              className="w-10 h-10 flex items-center justify-center text-emerald-600 hover:bg-emerald-50 active:scale-95 rounded-full transition"
            >
              <RotateCcw size={18} />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Edit credential"
              onClick={() => startEditCredential(selectedItem)}
              className="w-10 h-10 flex items-center justify-center text-[#B39256] hover:bg-amber-50 active:scale-95 rounded-full transition"
            >
              <Pencil size={18} />
            </button>
          )}

          <button
            type="button"
            aria-label={selectedItem.isTrashed ? 'Delete permanently' : 'Move to trash'}
            onClick={() => deleteCredential(selectedItem.id)}
            className="w-10 h-10 flex items-center justify-center text-red-600 hover:bg-red-50 active:scale-95 rounded-full transition"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar p-4 pb-[calc(7.5rem+env(safe-area-inset-bottom,24px))] space-y-4">
        {selectedItem.totpSecret && (
          <div className="bg-[#0E1726] text-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <p className="text-[10px] uppercase font-bold text-amber-300 tracking-wider flex items-center gap-1.5">
                <KeyRound size={12} className="shrink-0" />
                <span className="truncate">2FA Authenticator Code</span>
              </p>
              <p className="text-2xl font-mono font-bold tabular-nums tracking-wider mt-1" data-testid="totp-code">
                {totpCode ? formatTotpCode(totpCode) : '--- ---'}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">Refreshes in {totpRemaining}s</p>
              {totpError && <p role="alert" className="mt-1 text-[11px] text-red-300">{totpError}</p>}
            </div>
            <button
              type="button"
              aria-label="Copy 2FA code"
              disabled={!totpCode}
              onClick={() => handleCopyField('totp', totpCode)}
              className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 transition disabled:opacity-40"
            >
              {copiedField === 'totp' ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
            </button>
          </div>
        )}

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
          <div className="space-y-4">
            {selectedItem.username && (
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
                  <User size={16} />
                </div>
                <div className="flex-1">
                  <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Username</p>
                  <div className="flex items-center justify-between">
                    <p className="text-slate-900 font-medium break-all">{selectedItem.username}</p>
                    <button
                      type="button"
                      aria-label="Copy username"
                      onClick={() => handleCopyField('username', selectedItem.username)}
                      className="p-1.5 text-slate-400 hover:text-[#B39256] rounded-lg"
                    >
                      {copiedField === 'username' ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {selectedItem.email && (
              <div className="flex items-center gap-4">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
                  <Mail size={16} />
                </div>
                <div className="flex-1">
                  <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Email</p>
                  <div className="flex items-center justify-between">
                    <p className="text-slate-900 font-medium break-all">{selectedItem.email}</p>
                    <button
                      type="button"
                      aria-label="Copy email"
                      onClick={() => handleCopyField('email', selectedItem.email)}
                      className="p-1.5 text-slate-400 hover:text-[#B39256] rounded-lg"
                    >
                      {copiedField === 'email' ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500">
                <Lock size={16} />
              </div>
              <div className="flex-1">
                <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Password</p>
                <div className="flex items-center justify-between">
                  <p className="text-slate-900 font-mono font-bold tracking-widest break-all">
                    {showPassword[selectedItem.id] ? selectedItem.password : '••••••••••••'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => togglePasswordVisibility(selectedItem.id)}
                      className="text-[#B39256] text-xs font-bold"
                    >
                      {showPassword[selectedItem.id] ? 'HIDE' : 'SHOW'}
                    </button>
                    <button
                      type="button"
                      aria-label="Copy password"
                      onClick={() => handleCopyField('password', selectedItem.password)}
                      className="p-1.5 text-slate-400 hover:text-[#B39256] rounded-lg"
                    >
                      {copiedField === 'password' ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {(selectedItem.category || (Array.isArray(selectedItem.tags) && selectedItem.tags.length > 0)) && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
              {selectedItem.category || 'Personal'}
            </span>
            {Array.isArray(selectedItem.tags) &&
              selectedItem.tags.map((tag) => {
                const label = cleanTag(tag);
                return label ? (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-[#8C6D34]"
                  >
                    <Tag size={11} />
                    {label}
                  </span>
                ) : null;
              })}
          </div>
        )}

        {selectedItem.notes && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
            <div className="flex items-center gap-2 mb-3">
              <FileText size={16} className="text-slate-400" />
              <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Secure Notes</p>
            </div>
            <p className="text-slate-700 text-sm whitespace-pre-wrap leading-relaxed break-words">{selectedItem.notes}</p>
          </div>
        )}

        {selectedItem.attachments?.length > 0 && (
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
            <div className="flex items-center gap-2 mb-4">
              <Paperclip size={16} className="text-slate-400" />
              <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Secure Attachments</p>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {selectedItem.attachments.map((file) => (
                <div
                  key={file.id}
                  className="p-3 border border-slate-100 rounded-xl flex items-center justify-between hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-50 text-[#B39256] rounded-lg">
                      <FileText size={16} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-800 truncate max-w-[150px]">{file.name}</p>
                      <p className="text-[10px] text-slate-400 font-medium">{file.size}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadFile(file)}
                    className="p-2 text-[#B39256] hover:bg-amber-50 rounded-lg"
                  >
                    <Download size={16} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="text-center text-[10px] text-slate-400 font-medium">
          Added on {selectedItem.createdAt}
          {selectedItem.updatedAt && selectedItem.updatedAt !== selectedItem.createdAt
            ? ` • Updated on ${selectedItem.updatedAt}`
            : ''}
        </p>
      </main>
    </div>
  );


  const renderAudit = () => {
    const scoreColor =
      auditReport.score >= 80
        ? 'text-emerald-400'
        : auditReport.score >= 50
          ? 'text-amber-400'
          : 'text-red-400';

    const sections = [
      { key: 'weak', title: 'Weak Passwords', items: auditReport.weak, badge: 'bg-red-50 text-red-700' },
      { key: 'reused', title: 'Reused Passwords', items: auditReport.reused, badge: 'bg-amber-50 text-amber-700' },
      {
        key: 'missing2fa',
        title: 'Missing 2FA',
        items: auditReport.missing2fa,
        badge: 'bg-[var(--koshak-gold-100)] text-[var(--koshak-navy-900)]',
      },
      { key: 'aged', title: 'Aged >180 Days', items: auditReport.aged, badge: 'bg-slate-100 text-slate-700' },
    ];

    return (
      <div className="flex flex-col min-h-full bg-slate-50 pb-24">
        <header className="p-4 pt-[calc(1rem+env(safe-area-inset-top))] bg-[#0E1726] text-white rounded-b-3xl shadow-md flex items-center gap-3 sticky top-0 z-10">
          <button
            type="button"
            aria-label="Back to vault"
            onClick={() => setView('home')}
            className="p-2 hover:bg-white/10 rounded-full text-[#EFE0B9]"
          >
            <ChevronLeft />
          </button>
          <h2 className="text-lg font-bold text-[#EFE0B9]">Security Audit</h2>
        </header>

        <main className="flex-1 p-5 space-y-5">
          <div className="bg-[#0E1726] border border-[#D6BA82]/30 text-white rounded-2xl p-6 shadow-md flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Vault Health Score</p>
              <p className={`text-4xl font-bold mt-1 ${scoreColor}`} data-testid="audit-score">
                {auditReport.score}%
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Scanned {auditReport.total} active {auditReport.total === 1 ? 'credential' : 'credentials'} locally
              </p>
            </div>
            <ShieldAlert size={36} className={scoreColor} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            {sections.slice(0, 3).map((s) => (
              <div key={s.key} className="bg-white rounded-2xl p-3 border border-slate-100 text-center">
                <p className="text-xl font-bold text-slate-900">{s.items.length}</p>
                <p className="text-[10px] font-semibold text-slate-500 mt-0.5">{s.title}</p>
              </div>
            ))}
          </div>

          {sections.map((section) => (
            <div key={section.key} className="bg-white rounded-2xl p-4 border border-slate-100 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${section.badge}`}>
                  {section.items.length}
                </span>
              </div>
              {section.items.length === 0 ? (
                <p className="text-xs text-slate-400">All clear — no issues found.</p>
              ) : (
                <div className="space-y-2">
                  {section.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedItem(item);
                        startEditCredential(item);
                      }}
                      className="w-full p-3 rounded-xl border border-slate-100 hover:bg-slate-50 flex items-center justify-between text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{item.username || item.email}</p>
                      </div>
                      <span className="text-[11px] font-bold text-[#B39256] ml-2">Fix</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </main>
      </div>
    );
  };

  const renderSettings = () => {
    const archivedItems = credentials.filter((c) => c.isArchived && !c.isTrashed);
    const trashedItems = credentials.filter((c) => c.isTrashed);

    return (
      <div className="flex min-h-full flex-col bg-slate-50 pb-24">
        <header className="sticky top-0 z-10 rounded-b-3xl bg-[#0E1726] px-4 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] text-white shadow-md">
          <h1 className="text-base font-bold text-[#EFE0B9] flex items-center gap-2 mb-3">
            <Settings size={18} className="text-[#D6BA82]" />
            <span>Settings, Backups & Trash</span>
          </h1>
          <div className="grid grid-cols-3 gap-1.5 bg-[#162338] p-1 rounded-xl">
            {[
              { id: 'general', label: 'Security' },
              { id: 'archive', label: `Archive (${archivedItems.length})` },
              { id: 'trash', label: `Trash (${trashedItems.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSettingsTab(tab.id)}
                className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  settingsTab === tab.id ? 'bg-[#D6BA82] text-[#0E1726]' : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        <div className="space-y-3.5 p-4">
          {settingsTab === 'general' && (
            <>
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-3.5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Cryptographic Protection
                </p>

                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Biometric Unlock (SV-017)</p>
                    <p className="max-w-[15rem] text-[11px] text-slate-500">
                      Protects the vault key with your device biometrics.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={toggleBiometricPref}
                    aria-label="Toggle Biometric Unlock"
                    aria-pressed={biometricPref}
                    aria-busy={biometricBusy}
                    disabled={biometricBusy}
                    className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors disabled:cursor-wait disabled:opacity-60 ${
                      biometricPref ? 'bg-[#0E1726]' : 'bg-slate-300'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full transition-transform ${
                        biometricPref ? 'translate-x-5 bg-[#D6BA82]' : 'translate-x-0 bg-white'
                      }`}
                    />
                  </button>
                </div>

                {settingsError && (
                  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                    {settingsError}
                  </p>
                )}

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-700">Auto-Lock Timeout</span>
                  <select
                    value={autoLockSetting}
                    onChange={(e) => handleAutoLockChange(e.target.value)}
                    aria-label="Auto-Lock Timeout"
                    className="text-xs font-bold bg-slate-100 rounded-lg px-2.5 py-1.5 outline-none"
                  >
                    <option value="30000">30 seconds</option>
                    <option value="60000">1 minute</option>
                    <option value="120000">2 minutes</option>
                    <option value="300000">5 minutes</option>
                  </select>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-700">Clipboard Auto-Clear</span>
                  <select
                    value={clipboardSetting}
                    onChange={(e) => handleClipboardChange(e.target.value)}
                    aria-label="Clipboard Auto-Clear"
                    className="text-xs font-bold bg-slate-100 rounded-lg px-2.5 py-1.5 outline-none"
                  >
                    <option value="15000">15 seconds</option>
                    <option value="30000">30 seconds</option>
                    <option value="60000">60 seconds</option>
                  </select>
                </div>
              </div>

              <form
                onSubmit={handleChangeMasterPassword}
                className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-3 shadow-sm"
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Change Master Password
                </p>
                <input
                  type="password"
                  value={currentMasterPassword}
                  onChange={(e) => setCurrentMasterPassword(e.target.value)}
                  placeholder="Current Master Password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#B39256]"
                />
                <input
                  type="password"
                  value={newMasterPassword}
                  onChange={(e) => setNewMasterPassword(e.target.value)}
                  placeholder="New Master Password"
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#B39256]"
                />
                <input
                  type="password"
                  value={confirmNewMasterPassword}
                  onChange={(e) => setConfirmNewMasterPassword(e.target.value)}
                  placeholder="Confirm new Master Password"
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-[#B39256]"
                />
                <button
                  type="submit"
                  disabled={passwordRotationBusy}
                  className="w-full rounded-xl bg-[#0E1726] px-3 py-2.5 text-xs font-bold text-[#EFE0B9] disabled:opacity-60"
                >
                  {passwordRotationBusy ? 'Rotating encryption key...' : 'Change Master Password'}
                </button>
              </form>

              <PasskeyPanel />

              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-2.5 shadow-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Encrypted Backup (.koshak JSON)
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBackupModalMode('export')}
                    className="p-3 rounded-xl bg-[#EFE0B9]/40 hover:bg-[#EFE0B9]/70 text-[#0E1726] font-bold text-xs flex flex-col items-center gap-1.5"
                  >
                    <Download size={18} />
                    <span>Export Backup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackupModalMode('import')}
                    className="p-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex flex-col items-center gap-1.5"
                  >
                    <Upload size={18} />
                    <span>Import Backup</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setGoogleDriveModalMode('export')}
                    className="p-3 rounded-xl border border-[#D6BA82]/40 bg-[#EFE0B9]/20 text-[#0E1726] font-bold text-xs flex flex-col items-center gap-1.5"
                  >
                    <Upload size={18} />
                    <span>Drive Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGoogleDriveModalMode('import')}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 font-bold text-xs flex flex-col items-center gap-1.5"
                  >
                    <Download size={18} />
                    <span>Drive Restore</span>
                  </button>
                </div>
              </div>
            </>
          )}

          {settingsTab === 'archive' && (
            <div className="space-y-2.5">
              {archivedItems.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-10">No archived credentials</p>
              ) : (
                archivedItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-white rounded-2xl border border-slate-200/80 flex items-center justify-between"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                      <p className="text-[11px] text-slate-500 truncate">{item.username || item.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVaultSection('archive');
                        setView('home');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#EFE0B9]/60 text-[#0E1726] text-xs font-bold flex items-center gap-1"
                    >
                      <RotateCcw size={12} />
                      <span>Manage</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {settingsTab === 'trash' && (
            <div className="space-y-2.5">
              {trashedItems.length === 0 ? (
                <p className="text-center text-xs text-slate-400 py-10">Trash is empty</p>
              ) : (
                trashedItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-white rounded-2xl border border-red-200/70 flex items-center justify-between"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                      <p className="text-[10px] font-semibold text-red-500">In recoverable trash</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVaultSection('trash');
                        setView('home');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 text-xs font-bold"
                    >
                      Manage
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderBottomNav = () => {
    const navItems = [
      {
        id: 'active',
        label: 'Vault',
        icon: ShieldCheck,
        count: sectionCounts.active,
        onClick: () => {
          setVaultSection('active');
          setView('home');
        },
        active: view === 'home' && vaultSection === 'active',
      },
      {
        id: 'archive',
        label: 'Archive',
        icon: Archive,
        count: sectionCounts.archive,
        onClick: () => {
          setVaultSection('archive');
          setView('home');
        },
        active: view === 'home' && vaultSection === 'archive',
      },
      {
        id: 'trash',
        label: 'Trash',
        icon: Trash2,
        count: sectionCounts.trash,
        onClick: () => {
          setVaultSection('trash');
          setView('home');
        },
        active: view === 'home' && vaultSection === 'trash',
      },
      {
        id: 'totp',
        label: '2FA',
        icon: KeyRound,
        count: protected2faCount,
        onClick: () => setView('totp'),
        active: view === 'totp',
      },
      {
        id: 'audit',
        label: 'Audit',
        icon: ShieldAlert,
        count: auditReport.weak.length + auditReport.reused.length,
        onClick: () => setView('audit'),
        active: view === 'audit',
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: Settings,
        count: 0,
        onClick: () => setView('settings'),
        active: view === 'settings',
      },
    ];

    return (
      <nav
        aria-label="Primary navigation"
        className="bg-white border-t border-slate-200 px-2 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] grid grid-cols-6 gap-1 shrink-0 z-30"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition-colors relative ${
                item.active ? 'text-[#0E1726] bg-[#EFE0B9]/60 font-bold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <div className="relative">
                <Icon size={18} />
                {item.count > 0 && item.id === 'audit' && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-red-500" />
                )}
              </div>
              <span className="text-[10px] font-semibold mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
    );
  };

  const showBottomNav = ['home', 'totp', 'audit', 'settings'].includes(view);

  return (
    <div className="flex items-center justify-center min-h-screen bg-slate-900 p-0 sm:p-4">
      <div className="w-full max-w-md h-[100vh] sm:h-[800px] bg-white sm:rounded-[3rem] sm:border-[8px] border-slate-800 shadow-2xl relative overflow-hidden">
        <div className="hidden sm:block absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-slate-800 rounded-b-2xl z-20" />

        <div className="h-full flex flex-col">
          {!dek ? (
            <div className="flex-1 min-h-0 overflow-y-auto">
              <VaultGate
                vaultState={vaultState}
                biometricEnabled={biometricPref}
                onInitialize={handleInitializeVault}
                onMigrate={handleMigrateVault}
                onUnlock={handleUnlockVault}
                onBiometricUnlock={handleBiometricUnlock}
                onImportBackup={() => setBackupModalMode('import')}
              />
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
                {view === 'home' && renderHome()}
                {view === 'add' && renderAdd()}
                {view === 'detail' && (selectedItem ? renderDetail() : null)}
                {view === 'totp' && (
                  <Suspense fallback={<p className="p-6 text-center text-xs text-slate-400">Loading authenticator...</p>}>
                    <TotpScreen
                      credentials={credentials}
                      onOpenCredential={(item) => openCredential(item)}
                    />
                  </Suspense>
                )}
                {view === 'audit' && renderAudit()}
                {view === 'settings' && renderSettings()}
              </div>
              {showBottomNav && renderBottomNav()}

              {googleDriveModalMode && (
                <Suspense
                  fallback={
                    <p className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B14]/75 text-xs text-white">
                      Loading Google Drive...
                    </p>
                  }
                >
                  <GoogleDriveModal
                    mode={googleDriveModalMode}
                    records={credentials}
                    kdfIterations={kdfIterations}
                    onImportRecords={handleMergedImport}
                    onPreviewImport={handleImportPreview}
                    onClose={() => setGoogleDriveModalMode(null)}
                    onExternalActivityChange={setIsExternalActivity}
                    onBackupCompleted={handleBackupCompleted}
                  />
                </Suspense>
              )}

              {showQrScanner && (
                <Suspense fallback={null}>
                  <TotpQrScanner
                    onDetected={(secret) => setFormData((prev) => ({ ...prev, totpSecret: secret }))}
                    onClose={() => setShowQrScanner(false)}
                  />
                </Suspense>
              )}
            </>
          )}

          {backupModalMode && (
            <Suspense
              fallback={
                <p className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B14]/75 text-xs text-white">
                  Loading backup tools...
                </p>
              }
            >
              <BackupModal
                mode={backupModalMode}
                records={credentials}
                kdfIterations={kdfIterations}
                onImportRecords={handleMergedImport}
                onPreviewImport={handleImportPreview}
                onClose={() => setBackupModalMode(null)}
                onExternalActivityChange={setIsExternalActivity}
                onBackupCompleted={handleBackupCompleted}
              />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;