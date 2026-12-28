package com.fepmods.music.online;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;
import org.json.JSONObject;

/** One origin, one POST endpoint, one channel bound to the bundled main page. */
final class LibraryChannel {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = new ThreadPoolExecutor(3,3,0L,TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<Runnable>(18));
    private volatile WebMessagePort endpoint;
    private static final String OPS = " register login logout list shelves add remove erase block createList getList dropList contact sendCode verifyCode social socialStats media ";

    void attach(WebView view) {
        if (endpoint != null || !(Player.BASE+"index.html").equals(view.getUrl())) return;
        WebMessagePort[] pair = view.createWebMessageChannel();
        final WebMessagePort here = endpoint = pair[0];
        here.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
            @Override public void onMessage(WebMessagePort from, WebMessage msg){
                if (here != endpoint || msg == null) return;
                String raw = msg.getData();
                if (raw == null || raw.length()>120000) return;
                int index = raw.indexOf('\n');
                if(index<1 || index>9 || !raw.substring(0,index).matches("[0-9]+")) return;
                final String id = raw.substring(0,index), body = raw.substring(index+1);
                try {
                    pool.execute(()->{
                        if (here != endpoint) return;
                        String result;
                        try { result=call(body); }
                        catch(UnknownHostException e){result="dns";}
                        catch(SocketTimeoutException e){result="timeout";}
                        catch(SSLException e){result="tls";}
                        catch(IOException e){result="network";}
                        catch(Exception e){result="invalid";}
                        answer(here,id,result);
                    });
                } catch(RejectedExecutionException e){answer(here,id,"wait");}
            }
        },ui);
        view.postWebMessage(new WebMessage("fep.library/1",new WebMessagePort[]{pair[1]}),Uri.parse(Player.ORIGIN));
    }
    private void answer(WebMessagePort here,String id,String result){
        ui.post(()->{if(here==endpoint)try{here.postMessage(new WebMessage(id+"\n"+result));}catch(IllegalStateException ignored){}});
    }
    private static String call(String body) throws Exception {
        JSONObject request=new JSONObject(body);
        String op=request.optString("op","");
        if(!op.matches("[A-Za-z]{1,24}")||!OPS.contains(" "+op+" ")||request.has("password")||
                request.optBoolean("remember",false)||request.optString("key","").startsWith("session:"))return "invalid";
        byte[] bytes=body.getBytes(StandardCharsets.UTF_8);
        if(bytes.length>110000)return "size";
        HttpsURLConnection c=(HttpsURLConnection)new URL(Player.ORIGIN+"/api/library").openConnection();
        try{
            c.setRequestMethod("POST");
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000); c.setReadTimeout(23000);
            c.setUseCaches(false); c.setDoOutput(true);
            c.setRequestProperty("Accept","application/json");
            c.setRequestProperty("Content-Type","text/plain;charset=UTF-8");
            c.setRequestProperty("Origin",Player.ORIGIN);
            c.setRequestProperty("User-Agent","FEP-Music/0.7.0 (Android)");
            c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            int status=c.getResponseCode();
            if(status<200||status>=300&&status<400)return "redirect";
            String type=c.getContentType();
            if(type==null||!type.toLowerCase(java.util.Locale.ROOT).startsWith("application/json"))return status+"\n";
            InputStream raw=status<400?c.getInputStream():c.getErrorStream();
            if(raw==null)return status+"\n";
            try(InputStream in=raw; ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];
                for(int n;(n=in.read(buf))!=-1;){
                    if(data.size()+n>1572864)return "size";
                    data.write(buf,0,n);
                }
                return status+"\n"+data.toString("UTF-8");
            }
        }finally{c.disconnect();}
    }
    void detach(){
        WebMessagePort old=endpoint;endpoint=null;
        if(old!=null)old.close();
    }
    void close(){detach();pool.shutdownNow();}
}
