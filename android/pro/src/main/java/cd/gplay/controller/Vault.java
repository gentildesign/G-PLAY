// SPDX-License-Identifier: AGPL-3.0-only
package cd.gplay.controller;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Réglages et clés des consoles. Chiffrés par une clé que le coffre du téléphone garde et ne rend jamais. */
final class Vault {
    private static final String STORE = "AndroidKeyStore", ALIAS = "g-play-pro", MODE = "AES/GCM/NoPadding";
    private final File file;
    Vault(Context c) { file = new File(c.getFilesDir(), "reglages.dat"); }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore s = KeyStore.getInstance(STORE); s.load(null); if (s.getKey(ALIAS, null) instanceof SecretKey k) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()); return g.generateKey();
    }

    synchronized void write(String text) {
        File fresh = new File(file.getPath() + ".neuf");
        try {
            Cipher c = Cipher.getInstance(MODE); c.init(Cipher.ENCRYPT_MODE, key()); byte[] b = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
            try (FileOutputStream o = new FileOutputStream(fresh)) { o.write(c.getIV()); o.write(b); o.getFD().sync(); } if (!fresh.renameTo(file)) Log.w("GPLAY", "réglages non gardés");
        } catch (GeneralSecurityException | IOException e) { Log.w("GPLAY", "réglages non gardés", e); }
    }

    /** Null si rien n'est gardé, ou si le coffre a été vidé : il faut alors associer la console de nouveau. */
    synchronized String read() {
        if (!file.exists()) return null;
        try (InputStream i = new FileInputStream(file)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] k = new byte[8192]; for (int n; (n = i.read(k)) > 0; ) o.write(k, 0, n); byte[] b = o.toByteArray(); if (b.length < 13) return null;
            Cipher c = Cipher.getInstance(MODE); c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Arrays.copyOf(b, 12))); return new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IOException e) { Log.w("GPLAY", "réglages illisibles", e); return null; }
    }
}
