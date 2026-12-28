package com.fepmods.music.online;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.os.Build;

/** Private receiver for our own explicit session callback and the system package change. */
public final class UpdateReceiver extends BroadcastReceiver {
    static final String STATUS=Channel.APP+".UPDATE_RESULT";
    static SharedPreferences prefs(Context context){return context.getSharedPreferences("updates",Context.MODE_PRIVATE);}
    static SharedPreferences.Editor clearSession(SharedPreferences p){
        return p.edit().remove("session").remove("expected").remove("started");
    }
    private static void replaced(Context context,SharedPreferences p){
        long expected=p.getLong("expected",0);
        if(expected<=0)return;
        long age=System.currentTimeMillis()-p.getLong("started",0);
        try{
            PackageInfo app=context.getPackageManager().getPackageInfo(context.getPackageName(),0);
            long installed=Build.VERSION.SDK_INT>=28?app.getLongVersionCode():app.versionCode;
            if(installed!=expected)return;
            // Do not open the player after an unrelated external install or an old session.
            clearSession(p).putBoolean("updated",true).remove("cached").remove("later").remove("error").commit();
            if(age>=0 && age<180000 && !((KeyguardManager)context.getSystemService(Context.KEYGUARD_SERVICE)).isKeyguardLocked()){
                Intent open=Intent.makeMainActivity(new ComponentName(context,Player.class))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
                context.startActivity(open); // Subject to the system's background launch policy.
            }
        }catch(Exception ignored){/* The launcher always remains available. */}
    }
    @Override public void onReceive(Context context,Intent intent) {
        SharedPreferences p=prefs(context);
        if(Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())){replaced(context,p);return;}
        if(!STATUS.equals(intent.getAction()))return;
        int session=intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1);
        if(session<0||session!=p.getInt("session",-1))return;
        int status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if(status==PackageInstaller.STATUS_SUCCESS){replaced(context,p);return;}
        Updater u=Updater.current;
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
            Intent next=intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if(next!=null && u!=null){u.confirm(next);return;}
            try{context.getPackageManager().getPackageInstaller().abandonSession(session);}catch(Exception ignored){}
        }
        String error="install";
        if(status==PackageInstaller.STATUS_FAILURE_ABORTED)error="cancelled";
        if(status==PackageInstaller.STATUS_FAILURE_STORAGE)error="storage";
        if(status==PackageInstaller.STATUS_FAILURE_BLOCKED)error="blocked";
        if(status==PackageInstaller.STATUS_FAILURE_INCOMPATIBLE)error="incompatible";
        if(status==PackageInstaller.STATUS_FAILURE_INVALID||status==PackageInstaller.STATUS_FAILURE_CONFLICT)error="invalid";
        clearSession(p).putString("error",error).putLong("later",System.currentTimeMillis()+86400000L).commit();
        if(u!=null)u.failure(error);
    }
}
