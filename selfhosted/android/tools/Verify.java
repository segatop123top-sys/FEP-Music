package com.fepmods.music.online;

import com.android.apksig.ApkVerifier;
import java.io.*;
import java.util.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.nio.file.*;

public final class Verify {
    static void require(boolean passed,String what){if(!passed)throw new AssertionError(what);}
    static X509Certificate verified(String path)throws Exception{
        ApkVerifier.Result result=new ApkVerifier.Builder(new File(path)).build().verify();
        require(result.isVerified()&&result.getSignerCertificates().size()==1,"APK signature");
        return result.getSignerCertificates().get(0);
    }
    static void badFile(Channel c,byte[] file)throws Exception{
        try{c.copyChecked(new ByteArrayInputStream(file),null,null);throw new AssertionError("Corrupt file accepted");}
        catch(SecurityException expected){}
    }
    public static void main(String[] args)throws Exception{
        String path="release/FEP-Music.apk";
        PublicKey trusted=verified(path).getPublicKey();
        if(args.length>7)require(trusted.equals(verified(args[7]).getPublicKey()),"Cannot upgrade previous package");
        Channel c=new Channel(Channel.APP,Integer.parseInt(args[0]),args[1],Integer.parseInt(args[2]),
            Integer.parseInt(args[3]),args[4],args[5]);
        require(c.authentic(trusted,args[6]),"Signed channel");
        Channel fake=new Channel(Channel.APP,c.code+1,c.version,c.minSdk,c.bytes,c.hash,c.notes);
        require(!fake.authentic(trusted,args[6]),"Version forgery");
        byte[] sig=Base64.getDecoder().decode(args[6]);sig[10]^=1;
        require(!c.authentic(trusted,Base64.getEncoder().encodeToString(sig)),"Signature forgery");
        require(!c.matches("com.fepmods.music",c.code,c.version,c.minSdk),"Wrong package");
        require(!c.matches(Channel.APP,c.code-1,c.version,c.minSdk),"Wrong code");
        require(!c.matches(Channel.APP,c.code,c.version,c.minSdk+1),"Wrong minimum SDK");
        require(!c.newer(c.code)&&!c.newer(c.code+1)&&c.newer(c.code-1),"Update order");
        require(Channel.due(21600001,1)&&!Channel.due(21599999,1)&&Channel.due(1,2),"Check interval");
        for(int i=0;i<32;i++)
            require(Channel.canAuto((i&1)>0,(i&2)>0,(i&4)>0,(i&8)>0,50,(i&16)>0?100:10)==(i==15),"Auto precondition "+i);
        byte[] file=Files.readAllBytes(Paths.get(path));
        int[] last={0};
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        c.copyChecked(new ByteArrayInputStream(file),out,n->{require(n>last[0],"Progress");last[0]=n;});
        require(Arrays.equals(out.toByteArray(),file)&&last[0]==file.length,"Session bytes");
        badFile(c,Arrays.copyOf(file,file.length-1));badFile(c,Arrays.copyOf(file,file.length+1));
        file[file.length/2]^=1;badFile(c,file);
        System.out.println("PASS: verified APK and signed feed, update order, clock, 32 auto states, byte stream, tamper, size, metadata");
    }
}
