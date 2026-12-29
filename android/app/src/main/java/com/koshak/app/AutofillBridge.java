package com.koshak.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;

@CapacitorPlugin(name = "AutofillBridge")
public class AutofillBridge extends Plugin {
    private static final String PREFS = "koshak_autofill";
    private static final String INDEX_KEY = "index";
    private static final String IV_KEY = "iv";
    private static final String KEY_ALIAS = "koshak_autofill_key";

    private static SecretKey getOrCreateKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }

    public static JSONArray readAutofillIndex(Context context) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String cipherText = prefs.getString(INDEX_KEY, null);
            String ivText = prefs.getString(IV_KEY, null);
            if (cipherText == null || ivText == null) return new JSONArray();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(),
                    new GCMParameterSpec(128, Base64.getDecoder().decode(ivText)));
            byte[] plain = cipher.doFinal(Base64.getDecoder().decode(cipherText));
            return new JSONArray(new String(plain, StandardCharsets.UTF_8));
        } catch (Exception ignored) {
            return new JSONArray();
        }
    }

    @PluginMethod
    public void syncAutofillIndex(PluginCall call) {
        try {
            JSArray records = call.getArray("records");
            JSONArray json = records != null ? new JSONArray(records.toString()) : new JSONArray();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
            byte[] cipherBytes = cipher.doFinal(json.toString().getBytes(StandardCharsets.UTF_8));
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(INDEX_KEY, Base64.getEncoder().encodeToString(cipherBytes))
                    .putString(IV_KEY, Base64.getEncoder().encodeToString(cipher.getIV()))
                    .apply();
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage(), error);
        }
    }

    @PluginMethod
    public void clearAutofillIndex(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        call.resolve();
    }
}
