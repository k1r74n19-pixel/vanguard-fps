package com.vanguard.fps;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView webView;
    private LanGameServer lanServer;
    private LanDiscovery lanDiscovery;
    private WifiManager.MulticastLock multicastLock;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0d1218"));
        applyImmersiveFullscreen();

        // Acquire Wi-Fi multicast lock so UDP LAN room beacons work reliably on Android phones
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                multicastLock = wifi.createMulticastLock("VanguardFpsLanLock");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception ignored) {}

        lanServer = new LanGameServer(this);
        lanDiscovery = new LanDiscovery();
        lanDiscovery.start();

        int localPort = 0;
        try {
            localPort = lanServer.startLocalLoopbackHttp();
        } catch (Exception ignored) {}

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0d1218"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage msg) {
                return true;
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(), "VanguardAndroid");
        setContentView(webView);

        String url = localPort > 0
                ? "http://127.0.0.1:" + localPort + "/index.html"
                : "file:///android_asset/www/index.html";
        webView.loadUrl(url);
    }

    private void applyImmersiveFullscreen() {
        View decor = getWindow().getDecorView();
        int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN;
        decor.setSystemUiVisibility(flags);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveFullscreen();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        applyImmersiveFullscreen();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        // Keep accidental edge-swipes from killing mid-match gameplay immediately
        if (webView != null) {
            webView.evaluateJavascript("if (window.vfpsHandleBack) window.vfpsHandleBack();", null);
        }
    }

    @Override
    protected void onDestroy() {
        if (lanDiscovery != null) lanDiscovery.stop();
        if (lanServer != null) lanServer.shutdownAll();
        if (multicastLock != null && multicastLock.isHeld()) {
            try { multicastLock.release(); } catch (Exception ignored) {}
        }
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private class AndroidBridge {
        @JavascriptInterface
        public String startLanHost(String roomName) {
            return lanServer.startLanHost(roomName).toString();
        }

        @JavascriptInterface
        public void stopLanHost() {
            lanServer.stopLanHost();
        }

        @JavascriptInterface
        public String getDiscoveredRooms() {
            return lanDiscovery.getRoomsJson();
        }

        @JavascriptInterface
        public String getLocalIp() {
            return LanGameServer.getLocalIpAddress();
        }
    }
}
