import React, { useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import jsQR from 'jsqr';
import { Camera as CameraIcon, X, AlertCircle } from 'lucide-react';
import { parseTotpSecret } from '../services/crypto/totp';

const TotpQrScanner = ({ onDetected, onClose }) => {
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);

  const scan = async () => {
    setError('');
    setScanning(true);
    try {
      const photo = await Camera.getPhoto({
        resultType: CameraResultType.DataUrl,
        source: CameraSource.Prompt,
        quality: 90,
        allowEditing: false,
      });
      const image = new Image();
      image.src = photo.dataUrl;
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = reject;
      });
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0);
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, canvas.width, canvas.height);
      const secret = parseTotpSecret(decoded?.data || '');
      if (!secret) {
        throw new Error('No valid otpauth://totp QR code was found.');
      }
      onDetected(secret);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan QR code.');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#060B14]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-t-3xl border border-[#D6BA82]/30 bg-[#0E1726] p-6 text-white sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#EFE0B9]">Scan TOTP QR</h3>
          <button type="button" onClick={onClose} aria-label="Close QR scanner" className="rounded-full p-1.5 text-slate-400 hover:bg-[#162338]">
            <X size={18} />
          </button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-300">
          Choose a QR image from the camera or photo library. Only the TOTP secret is extracted.
        </p>
        {error && <p role="alert" className="mt-3 flex items-center gap-2 text-xs text-red-300"><AlertCircle size={14} />{error}</p>}
        <button type="button" onClick={scan} disabled={scanning} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#D6BA82] py-3 text-sm font-bold text-[#0E1726] disabled:opacity-60">
          <CameraIcon size={18} />
          {scanning ? 'Scanning...' : 'Choose QR Image'}
        </button>
      </div>
    </div>
  );
};

export default TotpQrScanner;
