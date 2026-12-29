import React, { useState } from 'react';
import { Fingerprint } from 'lucide-react';
import { registerPasskey, authenticatePasskey } from '../services/auth/passkeyAuth';

const PASSKEY_KEY = 'koshak_passkeys';

const PasskeyPanel = () => {
  const [passkeys, setPasskeys] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(PASSKEY_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const savePasskeys = (next) => {
    localStorage.setItem(PASSKEY_KEY, JSON.stringify(next));
    setPasskeys(next);
  };

  const handleRegister = async () => {
    setBusy(true);
    setStatus('');
    try {
      const passkey = await registerPasskey('Koshak Vault');
      savePasskeys([...passkeys.filter((item) => item.id !== passkey.id), passkey]);
      setStatus('Passkey enrolled.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Passkey enrollment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthenticate = async (passkey) => {
    setBusy(true);
    setStatus('');
    try {
      const verified = await authenticatePasskey(passkey);
      setStatus(verified ? 'Passkey verified.' : 'Passkey verification failed.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Passkey authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 border border-slate-200/80 space-y-3 shadow-sm">
      <div className="flex items-center gap-2">
        <Fingerprint size={18} className="text-[#B39256]" />
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Passkey / FIDO2</p>
      </div>
      <p className="text-xs text-slate-500">
        Enroll a device passkey and verify it locally. A passkey is a second-factor gate; your Master Password remains required to decrypt the vault.
      </p>
      <button type="button" onClick={handleRegister} disabled={busy} className="w-full rounded-xl bg-[#0E1726] px-3 py-2.5 text-xs font-bold text-[#EFE0B9] disabled:opacity-60">
        {busy ? 'Working...' : 'Enroll Passkey'}
      </button>
      {passkeys.map((passkey) => (
        <div key={passkey.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
          <div>
            <p className="text-xs font-bold text-slate-900">{passkey.name}</p>
            <p className="text-[10px] text-slate-400">{new Date(passkey.createdAt).toLocaleDateString()}</p>
          </div>
          <button type="button" onClick={() => handleAuthenticate(passkey)} disabled={busy} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-700 disabled:opacity-60">
            Verify
          </button>
        </div>
      ))}
      {status && <p role="status" className="text-xs font-medium text-slate-600">{status}</p>}
    </div>
  );
};

export default PasskeyPanel;
