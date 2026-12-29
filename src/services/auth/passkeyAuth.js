import { decode } from 'cbor-x';

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function coseMapValue(map, key) {
  if (map instanceof Map) return map.get(key);
  return map?.[key];
}

function parseAttestation(attestationObject) {
  const attestation = decode(new Uint8Array(attestationObject));
  const authData = new Uint8Array(attestation.authData);
  if (authData.length < 37 || (authData[32] & 0x40) === 0) {
    throw new Error('Passkey attestation did not include a credential public key.');
  }
  const credIdLength = (authData[53] << 8) | authData[54];
  const credIdStart = 55;
  const credId = authData.slice(credIdStart, credIdStart + credIdLength);
  const coseKey = decode(authData.slice(credIdStart + credIdLength));
  const kty = coseMapValue(coseKey, 1);
  const alg = coseMapValue(coseKey, 3);
  const crv = coseMapValue(coseKey, -1);
  const x = coseMapValue(coseKey, -2);
  const y = coseMapValue(coseKey, -3);
  if (kty !== 2 || alg !== -7 || crv !== 1 || !x || !y) {
    throw new Error('Only ES256 P-256 passkeys are supported.');
  }
  return {
    credentialId: bytesToBase64Url(credId),
    publicKeyJwk: {
      kty: 'EC',
      crv: 'P-256',
      x: bytesToBase64Url(new Uint8Array(x)),
      y: bytesToBase64Url(new Uint8Array(y)),
      ext: true,
      key_ops: ['verify'],
    },
  };
}

function derSignatureToRaw(der) {
  if (der[0] !== 0x30) throw new Error('Invalid passkey signature.');
  let offset = 2;
  if (der[1] & 0x80) offset = 2 + (der[1] & 0x7f);
  const readInteger = () => {
    if (der[offset] !== 0x02) throw new Error('Invalid passkey signature integer.');
    let length = der[offset + 1];
    let start = offset + 2;
    if (length & 0x80) {
      const lengthBytes = length & 0x7f;
      length = 0;
      for (let i = 0; i < lengthBytes; i += 1) {
        length = (length << 8) | der[start + i];
      }
      start += lengthBytes;
    }
    if (der[start] === 0) start += 1;
    const value = der.slice(start, start + length);
    offset = start + value.length;
    return value;
  };
  const r = readInteger();
  const s = readInteger();
  const raw = new Uint8Array(64);
  raw.set(r.slice(Math.max(0, r.length - 32)), 32 - Math.min(32, r.length));
  raw.set(s.slice(Math.max(0, s.length - 32)), 64 - Math.min(32, s.length));
  return raw;
}

export async function registerPasskey(name = 'Koshak Vault') {
  if (!navigator.credentials?.create) throw new Error('Passkeys are not supported in this browser/WebView.');
  const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const userId = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: 'Koshak', id: window.location.hostname || 'localhost' },
      user: {
        id: userId,
        name: `koshak-${Date.now()}`,
        displayName: name,
      },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
      attestation: 'none',
      timeout: 60000,
    },
  });
  if (!credential) throw new Error('Passkey enrollment was cancelled.');
  const parsed = parseAttestation(credential.response.attestationObject);
  return {
    id: parsed.credentialId,
    name,
    publicKeyJwk: parsed.publicKeyJwk,
    createdAt: Date.now(),
  };
}

export async function authenticatePasskey(passkey) {
  if (!navigator.credentials?.get) throw new Error('Passkeys are not supported in this browser/WebView.');
  const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [{ id: base64UrlToBytes(passkey.id), type: 'public-key' }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  if (!credential) throw new Error('Passkey authentication was cancelled.');
  const response = credential.response;
  const clientDataHash = await globalThis.crypto.subtle.digest('SHA-256', response.clientDataJSON);
  const signed = new Uint8Array(response.authenticatorData.byteLength + clientDataHash.byteLength);
  signed.set(new Uint8Array(response.authenticatorData), 0);
  signed.set(new Uint8Array(clientDataHash), response.authenticatorData.byteLength);
  const publicKey = await globalThis.crypto.subtle.importKey(
    'jwk',
    passkey.publicKeyJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  const rawSignature = derSignatureToRaw(new Uint8Array(response.signature));
  return globalThis.crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    rawSignature,
    signed
  );
}
