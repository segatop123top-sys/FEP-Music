package com.fepmods.music.online;

import android.app.*;
import android.content.*;
import android.content.pm.PackageInstaller;
import android.net.*;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import java.io.*;
import java.util.concurrent.*;
import org.json.*;

final class Updater {
    static Updater current;
    static final int ACCESS=550;
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Player player;
    private final SharedPreferences p;
    private final Releases repo;
    private WebMessagePort port;
    private Releases.Entry entry;
    private volatile boolean closed,visible,idle;
    private volatile int generation;
    private long checked,attempt;
    private int received;
    private boolean started,updated;
    private Intent confirmation;
    private String phase="idle",error="";
    private final Runnable periodic=()->pulse();

    Updater(Player activity){
        player=activity; p=UpdateReceiver.prefs(activity); repo=new Releases(activity);
        checked=p.getLong("checked",0);
        int session=p.getInt("session",-1);
        if(session>=0 && p.getLong("expected",0)==repo.installed){
            // The new activity may be created before the replacement broadcast.
            UpdateReceiver.clearSession(p).putBoolean("updated",true).remove("cached").remove("later").remove("error").commit();
        }
        updated=p.getBoolean("updated",false) || (p.getLong("seen",0)>0 && p.getLong("seen",0)<repo.installed);
        p.edit().putLong("seen",repo.installed).remove("updated").apply();
        current=this;
    }
    void attach(WebView view) {
        if(closed||port!=null)return;
        // Transfer one capability only to our local main document; no JavascriptInterface in embeds.
        WebMessagePort[] pair=view.createWebMessageChannel();
        final WebMessagePort bound=pair[0];
        port=bound;
        port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
            @Override public void onMessage(WebMessagePort source,WebMessage msg){
                String cmd=msg.getData();
                if(!closed && bound==port && cmd!=null && cmd.length()<32) command(cmd);
            }
        },ui);
        view.postWebMessage(new WebMessage("fep.update/1",new WebMessagePort[]{pair[1]}),Uri.parse(Player.ORIGIN));
    }
    void detach(){
        idle=false;
        if(port!=null){port.close();port=null;}
    }
    void close(){
        closed=true;generation++;visible=false;ui.removeCallbacksAndMessages(null);detach();
        if(current==this)current=null;
    }
    private boolean auto(){return p.getBoolean("auto",false);}
    private boolean checks(){return p.getBoolean("checks",true);}
    private boolean wifi(){return p.getBoolean("wifi",true);}
    private boolean allowed(){return player.getPackageManager().canRequestPackageInstalls();}
    private boolean deferred(){return p.getLong("later",0)>System.currentTimeMillis();}
    private boolean network(){
        if(!wifi())return true;
        ConnectivityManager manager=(ConnectivityManager)player.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkCapabilities net=manager.getNetworkCapabilities(manager.getActiveNetwork());
        return net!=null && net.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            && net.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
    }
    private boolean busy(){
        return phase.equals("checking")||phase.equals("download")||phase.equals("install")||phase.equals("verify");
    }
    private void state(String name){phase=name;error="";send();}
    private void send(){
        if(port==null||closed)return;
        try{
            JSONObject data=new JSONObject().put("phase",phase).put("error",error)
                .put("version",repo.version).put("code",repo.installed).put("checked",checked)
                .put("checks",checks()).put("wifi",wifi()).put("auto",auto()).put("allowed",allowed())
                .put("silent",Build.VERSION.SDK_INT>=31).put("updated",updated)
                .put("received",received).put("later",deferred());
            if(entry!=null){
                Channel c=entry.release;
                data.put("next",c.version).put("nextCode",c.code).put("size",c.bytes).put("notes",c.notes);
            }
            port.postMessage(new WebMessage(data.toString()));
            updated=false;
        }catch(JSONException|IllegalStateException ignored){}
    }
    private void after(int id,Runnable action){
        ui.post(()->{if(!closed && id==generation)action.run();});
    }
    void resume(){
        visible=true;
        if(confirmation!=null){confirm(confirmation);return;}
        if(!started)return;
        if(phase.equals("install") && expired()){recover();return;}
        if(permissionResult())return;
        send();pulse();
    }
    void pause(){visible=false;idle=false;ui.removeCallbacks(periodic);}
    private void pulse(){
        ui.removeCallbacks(periodic);
        if(!visible||closed||!started)return;
        ui.postDelayed(periodic,60000);
        if(phase.equals("install")&&expired()){recover();return;}
        if(busy())return;
        long now=System.currentTimeMillis();
        if(checks()&&Channel.due(now,checked)&&(attempt==0||now-attempt>900000L||now<attempt)){
            check(false);
        }else if(phase.equals("available")||phase.equals("wifi"))maybeDownload();
        else if(phase.equals("ready"))send();
    }
    private boolean expired(){
        long since=System.currentTimeMillis()-p.getLong("started",System.currentTimeMillis());
        return since<0||since>=180000L;
    }
    private void recover(){
        int session=p.getInt("session",-1);
        if(session>=0)try{player.getPackageManager().getPackageInstaller().abandonSession(session);}catch(Exception ignored){}
        UpdateReceiver.clearSession(p).apply();confirmation=null;
        failure("cancelled");
    }
    private void start(){
        if(started){send();pulse();return;}
        started=true;
        int session=p.getInt("session",-1);
        if(session>=0){
            PackageInstaller.SessionInfo info=player.getPackageManager().getPackageInstaller().getSessionInfo(session);
            if(info!=null&&!expired()){state("install");pulse();return;}
            if(info!=null)try{player.getPackageManager().getPackageInstaller().abandonSession(session);}catch(Exception ignored){}
            UpdateReceiver.clearSession(p).apply();
        }
        String cached=p.getString("cached",null);
        if(cached==null){
            worker.execute(()->{repo.part.delete();repo.apk.delete();});
            state(checked>0?"current":"idle");pulse();return;
        }
        int id=++generation;
        state("verify");
        worker.execute(()->{
            repo.part.delete();
            try{
                Releases.Entry item=repo.parse(cached,0);
                if(!item.release.newer(repo.installed))throw new SecurityException();
                boolean ready=repo.cached(item.release);
                after(id,()->{
                    entry=item;
                    String problem=p.getString("error","");
                    if(!problem.isEmpty()){failure(problem);return;}
                    if(item.release.minSdk>Build.VERSION.SDK_INT){failure("incompatible");return;}
                    state(ready?"ready":"available");
                    if(ready&&permissionResult())return;
                    pulse();
                });
            }catch(Exception ex){
                repo.apk.delete();
                after(id,()->{p.edit().remove("cached").remove("waiting").apply();checked=0;state("idle");pulse();});
            }
        });
    }
    private void check(boolean manual){
        if(busy()||!visible)return;
        int id=++generation;received=0;
        attempt=System.currentTimeMillis();
        state("checking");
        worker.execute(()->{
            try{
                Releases.Entry found=repo.check();
                Channel c=found.release;
                boolean newer=c.newer(repo.installed);
                boolean cached=newer&&repo.cached(c);
                after(id,()->{
                    if(entry!=null && entry.release.code>c.code){failure("stale");return;}
                    checked=System.currentTimeMillis();
                    SharedPreferences.Editor edit=p.edit().putLong("checked",checked).remove("error");
                    if(entry==null||entry.release.code!=c.code)edit.remove("later");
                    if(!newer){
                        entry=null;edit.remove("cached").apply();state("current");return;
                    }
                    entry=found;edit.putString("cached",found.json).apply();
                    if(c.minSdk>Build.VERSION.SDK_INT){failure("incompatible");return;}
                    if(cached)state("ready");
                    else{state("available");maybeDownload();}
                });
            }catch(Exception ex){
                after(id,()->{
                    if(!manual&&entry!=null&&repo.apk.isFile()&&ex instanceof IOException){state("ready");return;}
                    failure(ex instanceof IOException?"network":"invalid");
                });
            }
        });
    }
    private void maybeDownload(){
        if(!auto()||!checks()||deferred()||!visible||entry==null||busy()){
            if(phase.equals("wifi"))state("available");
            return;
        }
        if(!network()){if(!phase.equals("wifi"))state("wifi");return;}
        download(true);
    }
    private void download(boolean automatic){
        if(entry==null||busy()||!visible)return;
        if(repo.apk.getParentFile().getUsableSpace()<entry.release.bytes*2L+2097152){failure("storage");return;}
        int id=++generation;
        Releases.Entry item=entry;
        received=0;state("download");
        worker.execute(()->{
            final int[] shown={-5};
            final long start=SystemClock.elapsedRealtime();
            try{
                repo.download(item,count->{
                    if(id!=generation||closed)throw new InterruptedIOException();
                    if(SystemClock.elapsedRealtime()-start>120000)throw new InterruptedIOException("Timeout");
                    int part=(int)(count*100L/item.release.bytes);
                    if(part>=shown[0]+2||count==0||count==item.release.bytes){
                        if(automatic&&wifi()&&!network())throw new InterruptedIOException("Metered");
                        shown[0]=part;
                        after(id,()->{received=count;if(count==item.release.bytes)phase="verify";send();});
                    }
                });
                after(id,()->state("ready"));
            }catch(Exception ex){
                after(id,()->{
                    if(automatic&&wifi()&&!network()){state("wifi");return;}
                    failure(ex instanceof IOException?"download":"invalid");
                });
            }
        });
    }
    private void allow(boolean enabling){
        if(!visible||busy())return;
        p.edit().putLong("waiting",System.currentTimeMillis()).putBoolean("enabling",enabling).commit();
        try{
            player.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+player.getPackageName())),ACCESS);
        }catch(ActivityNotFoundException|SecurityException ex){
            p.edit().remove("waiting").apply();failure("permission");
        }
    }
    boolean permissionResult(){
        long waiting=p.getLong("waiting",0);
        if(waiting==0)return false;
        long elapsed=System.currentTimeMillis()-waiting;
        if(elapsed<0||elapsed>180000){p.edit().remove("waiting").apply();return false;}
        boolean enabling=p.getBoolean("enabling",false);
        if(!enabling&&(!visible||!phase.equals("ready")))return false;
        p.edit().remove("waiting").apply();
        if(!allowed()){later();error="denied";send();return false;}
        if(enabling){enable();return false;}
        install(false);return true;
    }
    private void enable(){
        p.edit().putBoolean("auto",true).putBoolean("checks",true).remove("later").apply();
        send();if(phase.equals("idle")||phase.equals("error"))check(false);else pulse();
    }
    private void optIn(){
        if(!visible||busy())return;
        new AlertDialog.Builder(player).setTitle("Автообновление FEP Music")
            .setMessage("Плеер будет загружать подписанные обновления с GitHub и устанавливать их после паузы, пока открыт. До перезапуска будет 10 секунд, чтобы отложить обновление. После перезапуска потребуется снова войти в аккаунт. Android может запросить подтверждение.")
            .setNegativeButton("Отмена",null)
            .setPositiveButton("Включить",(d,which)->{if(allowed())enable();else allow(true);}).show();
    }
    private boolean autoReady(){
        return checks()&&Channel.canAuto(auto(),allowed(),visible,idle,System.currentTimeMillis(),p.getLong("later",0));
    }
    private void install(boolean automatic){
        if(!visible||entry==null||!phase.equals("ready")||(automatic&&!autoReady()))return;
        if(!allowed()){if(!automatic)allow(false);return;}
        int id=++generation;
        Releases.Entry item=entry;
        state("install");
        worker.execute(()->{
            try{
                Installer.install(player.getApplicationContext(),repo,item.release,automatic,
                    ()->!closed && generation==id && visible && (!automatic||autoReady()));
            }catch(Exception ex){
                after(id,()->{
                    if(ex instanceof InterruptedIOException){state("ready");return;}
                    failure(ex instanceof SecurityException?"invalid":"install");
                });
            }
        });
    }
    void confirm(Intent next){
        if(!visible){confirmation=next;return;}
        confirmation=null;
        try{player.startActivity(next);}
        catch(Exception ex){recover();}
    }
    void failure(String reason){
        p.edit().remove("error").apply();
        if(reason.equals("cancelled")){later();phase=entry==null?"idle":"ready";}
        else phase="error";
        error=reason;send();
    }
    private void later(){p.edit().putLong("later",System.currentTimeMillis()+86400000L).apply();}
    private void command(String cmd){
        switch(cmd){
        case "hello":start();if(p.getBoolean("enabling",false))permissionResult();return;
        case "busy":idle=false;return;
        case "idle":idle=true;return;
        }
        if(!visible||!started)return;
        if(cmd.equals("stop")&&phase.equals("download")){
            generation++;later();received=0;state("available");return;
        }
        if(busy())return;
        switch(cmd){
        case "check":check(true);break;
        case "download":if(phase.equals("available")||phase.equals("wifi"))download(false);break;
        case "install":install(false);break;
        case "automatic":install(true);break;
        case "later":later();send();break;
        case "checks":
            boolean was=checks();
            SharedPreferences.Editor edit=p.edit().putBoolean("checks",!was);
            if(was)edit.putBoolean("auto",false);
            edit.apply();send();pulse();break;
        case "wifi":p.edit().putBoolean("wifi",!wifi()).apply();send();pulse();break;
        case "auto":
            if(!auto())optIn();
            else{p.edit().putBoolean("auto",false).apply();send();pulse();}
            break;
        }
    }
}
