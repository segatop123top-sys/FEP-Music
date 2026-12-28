package com.fepmods.music.online;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.os.Build;
import java.io.*;

/** Installs only a signer-matched update of this app through the public package installer. */
final class Installer {
    static void install(Context context,Releases repo,Channel release,boolean automatic,Check check) throws Exception {
        repo.verify(release);
        PackageInstaller installer=context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        params.setSize(release.bytes);
        if(Build.VERSION.SDK_INT>=31){
            params.setRequireUserAction(automatic?PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED:
                PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        }
        if(Build.VERSION.SDK_INT>=33)params.setPackageSource(PackageInstaller.PACKAGE_SOURCE_DOWNLOADED_FILE);
        int session=installer.createSession(params);
        boolean committed=false;
        SharedPreferences p=UpdateReceiver.prefs(context);
        try(PackageInstaller.Session target=installer.openSession(session)){
            try(InputStream in=new FileInputStream(repo.apk);OutputStream out=target.openWrite("base.apk",0,release.bytes)){
                release.copyChecked(in,out,null);
                target.fsync(out);
            }
            Intent back=new Intent(context,UpdateReceiver.class).setAction(UpdateReceiver.STATUS);
            int flags=PendingIntent.FLAG_UPDATE_CURRENT;
            if(Build.VERSION.SDK_INT>=31)flags|=PendingIntent.FLAG_MUTABLE;
            PendingIntent callback=PendingIntent.getBroadcast(context,session,back,flags);
            if(!check.valid())throw new InterruptedIOException();
            if(!p.edit().putInt("session",session).putLong("expected",release.code)
                    .putLong("started",System.currentTimeMillis()).remove("error").commit())
                throw new IOException("Unable to record session");
            if(!check.valid())throw new InterruptedIOException();
            target.commit(callback.getIntentSender());committed=true;
        }finally{
            if(!committed){
                try{installer.abandonSession(session);}catch(Exception ignored){}
                if(p.getInt("session",-1)==session)UpdateReceiver.clearSession(p).commit();
            }
        }
    }
    interface Check {boolean valid();}
}
