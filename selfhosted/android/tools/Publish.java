package com.fepmods.music.online;

import java.nio.file.*;
import java.security.*;
import java.util.*;

/** Offline only, excluded from classes.dex. The private key never leaves PKCS12 storage on disk. */
public final class Publish {
    public static void main(String[] args) throws Exception {
        KeyStore keys=KeyStore.getInstance("PKCS12");
        char[] pass=Files.readAllLines(Paths.get("secret/pass")).get(0).toCharArray();
        try(java.io.InputStream in=Files.newInputStream(Paths.get("secret/release.p12"))) {keys.load(in,pass);}
        PrivateKey key=(PrivateKey)keys.getKey("fep-online",pass);
        Arrays.fill(pass,'\0');
        byte[] apk=Files.readAllBytes(Paths.get("release/FEP-Music.apk"));
        String hash=Channel.hex(MessageDigest.getInstance("SHA-256").digest(apk));
        String notes=Files.readAllLines(Paths.get("tools/notes.txt")).get(0);
        Channel c=new Channel(Channel.APP,Integer.parseInt(args[0]),args[1],Integer.parseInt(args[2]),apk.length,hash,notes);
        Signature s=Signature.getInstance("SHA256withRSA");
        s.initSign(key);
        s.update(c.payload());
        String sig=Base64.getEncoder().encodeToString(s.sign());
        if(!c.authentic(keys.getCertificate("fep-online").getPublicKey(),sig))throw new SecurityException("Signature");
        Files.write(Paths.get("release/update.json"),Arrays.asList("{",
            "  \"schema\": 1,","  \"packageName\": \""+Channel.APP+"\",","  \"versionCode\": "+c.code+",",
            "  \"versionName\": \""+c.version+"\",","  \"minSdk\": "+c.minSdk+",","  \"size\": "+apk.length+",",
            "  \"sha256\": \""+hash+"\",","  \"notes\": \""+notes.replace("\\","\\\\").replace("\"","\\\"")+"\",",
            "  \"signature\": \""+sig+"\"","}"));
    }
}
