package com.fepmods.music.online;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import java.io.*;
import org.json.JSONObject;
public final class Player extends Activity {
 static final String ORIGIN="https://fep-music-online.woodsypansy256.chatgpt.site";
 static final String BASE=ORIGIN+"/android-app-070/";
 private WebView web;
 private Updater updater;
 private final LibraryChannel library=new LibraryChannel();
 private ValueCallback<Uri[]> choose;
 private String pending;
 private boolean ready;
 private void external(Uri uri){
   if(!"https".equals(uri.getScheme())||uri.getHost()==null||uri.getUserInfo()!=null)return;
   try{startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}
   catch(ActivityNotFoundException e){Toast.makeText(this,"Открой ссылку в браузере",Toast.LENGTH_SHORT).show();}
 }
 private void readShare(Intent i){
   if(i==null||!Intent.ACTION_SEND.equals(i.getAction())||!"text/plain".equals(i.getType()))return;
   String value=i.getStringExtra(Intent.EXTRA_TEXT);
   if(value!=null&&value.length()<=30000){pending=value;dispatch();}
 }
 private void dispatch(){
   if(ready&&pending!=null&&web!=null&&web.getUrl()!=null&&web.getUrl().startsWith(BASE)){
     web.evaluateJavascript("window.fepReceive && window.fepReceive("+JSONObject.quote(pending)+")",null);
     pending=null;
   }
 }
 @Override public void onCreate(Bundle b){
   super.onCreate(b);
   FrameLayout root=new FrameLayout(this);
   root.setBackgroundColor(0xff101015);
   if(Build.VERSION.SDK_INT>=30){
     getWindow().setDecorFitsSystemWindows(false);
     root.setOnApplyWindowInsetsListener((v,insets)->{
       android.graphics.Insets a=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
       v.setPadding(a.left,a.top,a.right,a.bottom);return WindowInsets.CONSUMED;
     });
   }
   setContentView(root);
   updater=new Updater(this);
   web=new WebView(this);web.setBackgroundColor(0xff101015);
   root.addView(web,new FrameLayout.LayoutParams(-1,-1));
   WebSettings s=web.getSettings();
   s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);
   s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
   s.setMediaPlaybackRequiresUserGesture(false);s.setSupportMultipleWindows(false);
   s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSafeBrowsingEnabled(true);
   CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
   web.setWebViewClient(new WebViewClient(){
     @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
       Uri uri=req.getUrl();
       if(!req.getMethod().equals("GET")||!uri.toString().startsWith(BASE))return null;
       String file=uri.getPath().substring("/android-app-070/".length());
       if(file.isEmpty())file="index.html";
       if(!file.matches("(?:assets/)?[a-zA-Z0-9_-]+\\.(?:html|css|js|mp3|svg|webp|ttf|webmanifest|png)"))return new WebResourceResponse("text/plain","utf-8",null);
       String ext=file.substring(file.lastIndexOf('.')+1);
       String mime=ext.equals("html")?"text/html":ext.equals("js")?"application/javascript":ext.equals("css")?"text/css":ext.equals("svg")?"image/svg+xml":ext.equals("mp3")?"audio/mpeg":ext.equals("webp")?"image/webp":ext.equals("png")?"image/png":ext.equals("webmanifest")?"application/manifest+json":"font/ttf";
       try{return new WebResourceResponse(mime,mime.startsWith("text/")||ext.equals("js")?"UTF-8":null,getAssets().open(file));}
       catch(IOException e){return new WebResourceResponse("text/plain","UTF-8",null);}
     }
     @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
       if(!r.isForMainFrame())return false;
       if(r.getUrl().toString().startsWith(BASE))return false;
       if(r.hasGesture())external(r.getUrl());
       return true;
     }
     @Override public void onPageStarted(WebView v,String url,android.graphics.Bitmap icon){
       ready=false;
       updater.detach();library.detach();
     }
     @Override public void onPageFinished(WebView v,String url){
       if((BASE+"index.html").equals(url)&&url.equals(v.getUrl())){ready=true;dispatch();updater.attach(v);library.attach(v);}
     }
   });
   web.setWebChromeClient(new WebChromeClient(){
     @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
       if(choose!=null)choose.onReceiveValue(null);
       choose=callback;
       boolean audio=Arrays.toString(params.getAcceptTypes()).contains("audio");
       Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
       pick.setType(audio?"audio/*":"*/*");
       pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
       pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
       try{startActivityForResult(pick,42);}
       catch(ActivityNotFoundException e){choose.onReceiveValue(null);choose=null;}
       return true;
     }
   });
   readShare(getIntent());
   web.loadUrl(BASE+"index.html");
 }
 @Override protected void onResume(){super.onResume();if(updater!=null)updater.resume();}
 @Override protected void onPause(){if(updater!=null)updater.pause();super.onPause();}
 @Override protected void onNewIntent(Intent i){super.onNewIntent(i);readShare(i);}
 @Override protected void onActivityResult(int request,int result,Intent i){
   super.onActivityResult(request,result,i);
   if(request==Updater.ACCESS){updater.permissionResult();return;}
   if(request!=42||choose==null)return;
   ArrayList<Uri> files=new ArrayList<>();
   if(result==RESULT_OK&&i!=null){
     if(i.getClipData()!=null){
       ClipData d=i.getClipData();
       for(int n=0;n<Math.min(300,d.getItemCount());n++)files.add(d.getItemAt(n).getUri());
     }else if(i.getData()!=null)files.add(i.getData());
   }
   files.removeIf(u->u==null||!"content".equals(u.getScheme())||checkUriPermission(u,android.os.Process.myPid(),android.os.Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)!=android.content.pm.PackageManager.PERMISSION_GRANTED);
   choose.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));choose=null;
 }
 @Override public void onBackPressed(){
   web.evaluateJavascript("(function(){if(window.fepBack && window.fepBack())return true;if(window.scrollY>100){window.scrollTo(0,0);return true;}return false;})()",
    value->{if(!"true".equals(value))moveTaskToBack(true);});
 }
 @Override protected void onDestroy(){
   library.close();if(updater!=null)updater.close();
   if(choose!=null)choose.onReceiveValue(null);
   if(web!=null){web.stopLoading();web.destroy();web=null;}
   super.onDestroy();
 }
}
