package com.fepmods.music.online;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.Base64;

/** Fixed-format signed channel. No host names, commands or file paths come from the network. */
final class Channel {
    static final String APP = "com.fepmods.music.online";
    static final int LIMIT = 64 * 1024 * 1024;
    final int code, minSdk, bytes;
    final String version, hash, notes;
    Channel(String pkg, int code, String version, int minSdk, int bytes, String hash, String notes) {
        if (!APP.equals(pkg) || code <= 0 || !version.matches("[0-9]{1,5}\\.[0-9]{1,5}\\.[0-9]{1,5}")
                || minSdk < 26 || minSdk > 99 || bytes < 1024 || bytes > LIMIT
                || !hash.matches("[a-f0-9]{64}") || notes.length() > 400
                || notes.matches("(?s).*[\\p{Cntrl}\\p{Cf}].*")) throw new SecurityException("Channel format");
        this.code=code; this.version=version; this.minSdk=minSdk;
        this.bytes=bytes; this.hash=hash; this.notes=notes;
    }
    byte[] payload() {
        return ("FEP Music update v1\n"+APP+"\n"+code+"\n"+version+"\n"+minSdk+"\n"+bytes+"\n"+hash+"\n"+notes+"\n")
                .getBytes(StandardCharsets.UTF_8);
    }
    boolean authentic(PublicKey cert, String signature) throws GeneralSecurityException {
        Signature verifier = Signature.getInstance("SHA256withRSA");
        verifier.initVerify(cert);
        verifier.update(payload());
        return verifier.verify(Base64.getDecoder().decode(signature));
    }
    boolean newer(long installed) { return code > installed; }
    boolean matches(String pkg, long build, String name, int min) {
        return APP.equals(pkg) && code == build && version.equals(name) && minSdk == min;
    }
    static String hex(byte[] data) {
        final String digits="0123456789abcdef";
        StringBuilder s=new StringBuilder(data.length*2);
        for(byte b:data) s.append(digits.charAt((b>>4)&15)).append(digits.charAt(b&15));
        return s.toString();
    }
    interface Tick { void progress(int count) throws IOException; }
    // A file must be complete before it can become a candidate. Recheck while writing the session.
    void copyChecked(InputStream in, OutputStream out, Tick progress) throws IOException, GeneralSecurityException {
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[32768];
        int total=0;
        for(int n;(n=in.read(buffer))!=-1;) {
            total+=n;
            if(total>bytes) throw new SecurityException("Size");
            if(out!=null) out.write(buffer,0,n);
            sha.update(buffer,0,n);
            if(progress!=null) progress.progress(total);
        }
        if(total!=bytes || !hash.equals(hex(sha.digest()))) throw new SecurityException("Checksum");
    }
    static boolean due(long now,long last) {return last<=0 || now<last || now-last>=6L*3600*1000;}
    static boolean canAuto(boolean enabled,boolean allowed,boolean visible,boolean idle,long now,long deferUntil) {
        return enabled && allowed && visible && idle && now>=deferUntil;
    }
}
