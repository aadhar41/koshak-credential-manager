import React, { useState } from 'react';
import { Cloud, X, AlertCircle } from 'lucide-react';
import {
  requestGoogleAccessToken,
  uploadEncryptedBackupToDrive,
  listDriveBackups,
  downloadDriveBackup,
} from '../services/backup/googleDriveBackup';
import {
  createEncryptedBackup,
  parseAndDecryptBackup,
} from '../services/backup/encryptedBackup';

const GoogleDriveModal = ({
  mode,
  records,
  kdfIterations,
  onImportRecords,
  onClose,
  onExternalActivityChange,
  onBackupCompleted,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [backups, setBackups] = useState([]);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isExport = mode === 'export';

  const authorize = async () => {
    onExternalActivityChange?.(true);
    try {
      return await requestGoogleAccessToken();
    } finally {
      onExternalActivityChange?.(false);
    }
  };

  const handleExport = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8 || password !== confirmPassword) {
      setError('Backup passphrase must be at least 8 characters and match.');
      return;
    }
    setBusy(true);
    try {
      const accessToken = await authorize();
      const encryptedJson = await createEncryptedBackup(records, password, kdfIterations);
      const fileName = `koshak-backup-${new Date().toISOString().split('T')[0]}.koshak`;
      await uploadEncryptedBackupToDrive(accessToken, encryptedJson, fileName);
      onBackupCompleted?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive backup failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadBackups = async () => {
    setBusy(true);
    setError('');
    try {
      const accessToken = await authorize();
      const files = await listDriveBackups(accessToken);
      setBackups(files);
      setSelectedFileId(files[0]?.id || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to list Google Drive backups.');
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (e) => {
    e.preventDefault();
    setError('');
    if (!selectedFileId) {
      setError('Select a Google Drive backup first.');
      return;
    }
    if (password.length < 8) {
      setError('Enter the backup passphrase (at least 8 characters).');
      return;
    }
    setBusy(true);
    try {
      const accessToken = await authorize();
      const rawText = await downloadDriveBackup(accessToken, selectedFileId);
      const result = await parseAndDecryptBackup(rawText, password);
      await onImportRecords(result.records);
      onBackupCompleted?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#060B14]/75 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isExport ? 'Google Drive Backup' : 'Restore from Google Drive'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-[#D6BA82]/30 bg-[#0E1726] px-5 pt-3 pb-[calc(2.5rem+env(safe-area-inset-bottom,24px))] text-white shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25 sm:hidden" />

        <div className="flex items-center justify-between border-b border-[#D6BA82]/20 pb-3">
          <div className="flex items-center gap-2 text-[#D6BA82] min-w-0">
            <Cloud size={20} className="shrink-0" />
            <h3 className="truncate text-base font-bold text-[#EFE0B9]">
              {isExport ? 'Google Drive Backup' : 'Restore from Google Drive'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-[#162338] hover:text-white active:scale-95"
          >
            <X size={18} />
          </button>
        </div>

        {isExport ? (
          <form onSubmit={handleExport} className="mt-4 space-y-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Backup passphrase"
              className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm text-white placeholder:text-slate-400 outline-none focus:border-[#D6BA82]"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm backup passphrase"
              className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm text-white placeholder:text-slate-400 outline-none focus:border-[#D6BA82]"
            />
            {error && (
              <p role="alert" className="flex items-center gap-2 text-xs text-red-300">
                <AlertCircle size={14} className="shrink-0" />
                <span>{error}</span>
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#D6BA82] py-3 text-sm font-bold text-[#0E1726] transition active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? 'Uploading...' : 'Upload Encrypted Backup'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleImport} className="mt-4 space-y-3">
            <button
              type="button"
              onClick={handleLoadBackups}
              disabled={busy}
              className="w-full rounded-xl border border-[#D6BA82]/40 px-3 py-2.5 text-sm font-bold text-[#EFE0B9] transition active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? 'Loading...' : 'Load Google Drive Backups'}
            </button>
            {backups.length > 0 && (
              <select
                value={selectedFileId}
                onChange={(e) => setSelectedFileId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm text-white outline-none focus:border-[#D6BA82]"
              >
                {backups.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name} • {file.modifiedTime}
                  </option>
                ))}
              </select>
            )}
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Backup passphrase"
              className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm text-white placeholder:text-slate-400 outline-none focus:border-[#D6BA82]"
            />
            {error && (
              <p role="alert" className="flex items-center gap-2 text-xs text-red-300">
                <AlertCircle size={14} className="shrink-0" />
                <span>{error}</span>
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#D6BA82] py-3 text-sm font-bold text-[#0E1726] transition active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? 'Restoring...' : 'Restore Selected Backup'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default GoogleDriveModal;
