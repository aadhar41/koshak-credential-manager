import React, { useEffect, useMemo, useState } from 'react';
import { KeyRound, ChevronRight, AlertCircle } from 'lucide-react';
import {
  formatTotpCode,
  generateTotpCode,
  getTotpTimeRemaining,
  isValidBase32Secret,
} from '../services/crypto/totp';

const TotpScreen = ({ credentials, onOpenCredential }) => {
  const items = useMemo(
    () => credentials.filter((item) => !item.isTrashed && !item.isArchived && item.totpSecret),
    [credentials]
  );
  const [codes, setCodes] = useState({});
  const [errors, setErrors] = useState({});
  const [remaining, setRemaining] = useState(30);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const nextCodes = {};
      const nextErrors = {};
      await Promise.all(
        items.map(async (item) => {
          if (!isValidBase32Secret(item.totpSecret)) {
            nextErrors[item.id] = 'Invalid TOTP secret';
            return;
          }
          try {
            nextCodes[item.id] = await generateTotpCode(item.totpSecret);
          } catch {
            nextErrors[item.id] = 'Unable to generate code';
          }
        })
      );
      if (active) {
        setCodes(nextCodes);
        setErrors(nextErrors);
        setRemaining(getTotpTimeRemaining(30));
      }
    };
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [items]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50">
      <header className="sticky top-0 z-10 rounded-b-3xl bg-[#0E1726] px-4 pb-4 pt-[calc(1.25rem+env(safe-area-inset-top))] text-white shadow-md">
        <div className="flex items-center gap-2 text-[#EFE0B9]">
          <KeyRound size={20} />
          <h1 className="text-base font-bold">Authenticator Codes</h1>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Live 6-digit codes for credentials with TOTP secrets. Refreshes in {remaining}s.
        </p>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto no-scrollbar space-y-3 p-4 pb-[calc(96px+env(safe-area-inset-bottom))]">
        {items.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center text-slate-400">
            <KeyRound size={40} className="mb-3 opacity-30" />
            <p className="text-sm font-semibold">No TOTP credentials</p>
            <p className="mt-1 max-w-xs text-xs">
              Add a Base32 secret or otpauth://totp URI to a credential to see live codes here.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenCredential(item)}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-[#D6BA82]/60 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">{item.title}</p>
                  <p className="truncate text-[11px] text-slate-500">{item.username || item.email || item.category}</p>
                </div>
                <ChevronRight size={18} className="shrink-0 text-slate-400" />
              </div>
              {errors[item.id] ? (
                <p role="alert" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-red-600">
                  <AlertCircle size={14} />
                  {errors[item.id]}
                </p>
              ) : (
                <p className="mt-3 font-mono text-2xl font-bold tracking-widest text-[#0E1726]">
                  {codes[item.id] ? formatTotpCode(codes[item.id]) : '--- ---'}
                </p>
              )}
            </button>
          ))
        )}
      </main>
    </div>
  );
};

export default TotpScreen;
