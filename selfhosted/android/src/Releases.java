package com.fepmods.music.online;

import android.content.Context;
import android.content.pm.*;
import android.os.Build;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.cert.CertificateFactory;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

/** All I/O runs on the updater's serial worker. Only public, fixed GitHub endpoints. */
final class Releases {
    static final String[] ORIGINS={
        "https://raw.githubusercontent.com/segatop123top-sys/FEP-Music/main/",
        "https://segatop123top-sys.github.io/FEP-Music/"
    };
    static final class Entry {
        final String json;
        final Channel release;
        final int source;
        Entry(String json,Channel release,int source){this.json=json;this.release=release;this.source=source;}
    }
    private final PackageManager pm;
    private final PackageInfo current;
    final File apk,part;
    final long installed;
    final String version;
    private static int flags(){return Build.VERSION.SDK_INT>=28? PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;}
    private static long code(PackageInfo info){return Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;}
    private static byte[] signer(PackageInfo info){
        Signature[] sigs=Build.VERSION.SDK_INT>=28?
            (info.signingInfo==null?null:info.signingInfo.getApkContentsSigners()):info.signatures;
        if(sigs==null||sigs.length!=1)throw new SecurityException("Signer");
        return sigs[0].toByteArray();
    }
    Releases(Context context){
        pm=context.getPackageManager();
        try {current=pm.getPackageInfo(context.getPackageName(),flags());}
        catch(PackageManager.NameNotFoundException ex){throw new IllegalStateException(ex);}
        installed=code(current);
        version=current.versionName;
        apk=new File(context.getCacheDir(),"fep-update.apk");
        part=new File(context.getCacheDir(),"fep-update.part");
    }
    Entry parse(String json,int source)throws Exception {
        JSONObject m=new JSONObject(json);
        if(m.getInt("schema")!=1)throw new SecurityException("Channel schema");
        Channel c=new Channel(m.getString("packageName"),m.getInt("versionCode"),m.getString("versionName"),
            m.getInt("minSdk"),m.getInt("size"),m.getString("sha256"),m.getString("notes"));
        java.security.cert.Certificate cert=CertificateFactory.getInstance("X.509")
            .generateCertificate(new ByteArrayInputStream(signer(current)));
        if(!c.authentic(cert.getPublicKey(),m.getString("signature")))throw new SecurityException("Channel signature");
        return new Entry(json,c,source);
    }
    private static HttpsURLConnection connect(int source,String path)throws IOException {
        HttpsURLConnection conn=(HttpsURLConnection)new URL(ORIGINS[source]+path).openConnection();
        conn.setConnectTimeout(8500);conn.setReadTimeout(15000);
        conn.setUseCaches(false);conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("Cache-Control","no-cache");
        conn.setRequestProperty("Accept-Encoding","identity");
        conn.setRequestProperty("User-Agent","FEP-Music-Android/1");
        return conn;
    }
    private static InputStream input(HttpsURLConnection conn,int limit)throws IOException{
        if(conn.getResponseCode()!=200)throw new IOException("HTTP");
        if(conn.getContentLengthLong()>limit)throw new SecurityException("Size");
        return new BufferedInputStream(conn.getInputStream());
    }
    Entry check() throws Exception {
        Exception last=null;
        for(int i=0;i<ORIGINS.length;i++){
            HttpsURLConnection conn=connect(i,"update.json");
            try(InputStream in=input(conn,8192);ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buffer=new byte[2048];
                for(int n;(n=in.read(buffer))!=-1;){
                    if(data.size()+n>8192)throw new SecurityException("Manifest");
                    data.write(buffer,0,n);
                }
                Entry row=parse(new String(data.toByteArray(),StandardCharsets.UTF_8),i);
                if(row.release.code<installed)throw new IOException("Stale mirror");
                return row;
            }catch(IOException ex){last=ex;}
            finally{conn.disconnect();}
        }
        throw last;
    }
    void verify(Channel c)throws Exception {
        if(!c.newer(installed)||c.minSdk>Build.VERSION.SDK_INT)throw new SecurityException("Not an update");
        try(InputStream in=new FileInputStream(apk)){c.copyChecked(in,null,null);}
        PackageInfo found=pm.getPackageArchiveInfo(apk.getAbsolutePath(),flags());
        if(found==null||found.applicationInfo==null||
                !c.matches(found.packageName,code(found),found.versionName,found.applicationInfo.minSdkVersion)
                ||!Arrays.equals(signer(current),signer(found)))throw new SecurityException("Different app");
    }
    boolean cached(Channel c){
        if(!apk.isFile())return false;
        try{verify(c);return true;}catch(Exception invalid){apk.delete();return false;}
    }
    void download(Entry row,Channel.Tick tick)throws Exception{
        Channel c=row.release;
        if(!c.newer(installed)||c.minSdk>Build.VERSION.SDK_INT)throw new SecurityException("Version");
        for(int i=0;i<ORIGINS.length;i++){
            tick.progress(0);
            HttpsURLConnection conn=connect((row.source+i)%ORIGINS.length,"FEP-Music.apk");
            try{
                try(InputStream in=input(conn,c.bytes);FileOutputStream out=new FileOutputStream(part)){
                    c.copyChecked(in,out,tick);
                    out.getFD().sync();
                }
                if(!part.renameTo(apk))throw new IOException("Save");
                try{verify(c);}catch(Exception ex){apk.delete();throw ex;}
                return;
            }catch(InterruptedIOException interrupted){
                if(!(interrupted instanceof SocketTimeoutException)||i==ORIGINS.length-1)throw interrupted;
            }catch(IOException io){
                if(i==ORIGINS.length-1)throw io;
            }finally{conn.disconnect();part.delete();}
        }
    }
}
