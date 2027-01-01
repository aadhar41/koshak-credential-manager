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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#060B14]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" className="w-full max-w-md rounded-t-3xl border border-[#D6BA82]/30 bg-[#0E1726] p-6 text-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#D6BA82]/20 pb-3">
          <div className="flex items-center gap-2 text-[#D6BA82]">
            <Cloud size={20} />
            <h3 className="text-base font-bold text-[#EFE0B9]">
              {mode === 'export' ? 'Google Drive Backup' : 'Restore from Google Drive'}
            </h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Google Drive modal" className="rounded-full p-1.5 text-slate-400 hover:bg-[#162338]">
            <X size={18} />
          </button>
        </div>

        {mode === 'export' ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#060B14]/70 backdrop-blur-[2px]">
            <div className="w-full max-w-md rounded-t-3xl bg-[#0E1726] text-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,24px))] shadow-2xl border-t border-white/10">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
                <form onSubmit={handleExport} className="mt-4 space-y-3">
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Backup passphrase" className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm" />
                  <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm backup passphrase" className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm" />
                  {error && <p role="alert" className="flex items-center gap-2 text-xs text-red-300"><AlertCircle size={14} />{error}</p>}
                  <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#D6BA82] py-3 text-sm font-bold text-[#0E1726] disabled:opacity-60">
                    {busy ? 'Uploading...' : 'Upload Encrypted Backup'}
                  </button>
                </form>
              </div>
        </div>
        ) : (
          <form onSubmit={handleImport} className="mt-4 space-y-3">
            <button type="button" onClick={handleLoadBackups} disabled={busy} className="w-full rounded-xl border border-[#D6BA82]/40 px-3 py-2.5 text-sm font-bold text-[#EFE0B9] disabled:opacity-60">
              {busy ? 'Loading...' : 'Load Google Drive Backups'}
            </button>
            {backups.length > 0 && (
              <select value={selectedFileId} onChange={(e) => setSelectedFileId(e.target.value)} className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm">
                {backups.map((file) => <option key={file.id} value={file.id}>{file.name} • {file.modifiedTime}</option>)}
              </select>
            )}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Backup passphrase" className="w-full rounded-xl border border-slate-700 bg-[#162338] px-3 py-2.5 text-sm" />
            {error && <p role="alert" className="flex items-center gap-2 text-xs text-red-300"><AlertCircle size={14} />{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#D6BA82] py-3 text-sm font-bold text-[#0E1726] disabled:opacity-60">
              {busy ? 'Restoring...' : 'Restore Selected Backup'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default GoogleDriveModal;
