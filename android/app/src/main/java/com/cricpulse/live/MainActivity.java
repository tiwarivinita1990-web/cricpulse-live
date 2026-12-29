package com.cricpulse.live;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String PREFS_NAME = "cricpulse_prefs";
    private static final String KEY_SERVER_URL = "server_url";
    private static final String DEFAULT_WEB_URL = "https://tiwarivinita1990-web.github.io/cricpulse-live/";
    private static final String OFFLINE_FALLBACK = "file:///android_asset/www/index.html";

    private WebView webView;
    private TextView statusLabel;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0B1220"));

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setBackgroundColor(Color.parseColor("#111A2E"));
        toolbar.setPadding(24, 16, 24, 16);

        statusLabel = new TextView(this);
        statusLabel.setText("CricPulse Live");
        statusLabel.setTextColor(Color.parseColor("#10B981"));
        statusLabel.setTextSize(15f);
        LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        toolbar.addView(statusLabel, labelParams);

        Button refreshBtn = new Button(this);
        refreshBtn.setText("Sync");
        refreshBtn.setAllCaps(false);
        refreshBtn.setOnClickListener(v -> {
            if (webView != null) webView.reload();
        });
        toolbar.addView(refreshBtn);

        Button serverBtn = new Button(this);
        serverBtn.setText("Server");
        serverBtn.setAllCaps(false);
        serverBtn.setOnClickListener(v -> promptServerUrl());
        toolbar.addView(serverBtn);

        webView = new WebView(this);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new CricPulseJsBridge(), "CricPulseAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && url.startsWith("file://")) {
                    statusLabel.setText("CricPulse (Offline)");
                } else {
                    statusLabel.setText("CricPulse Live");
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    view.loadUrl(OFFLINE_FALLBACK);
                }
            }
        });

        root.addView(toolbar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(webView, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        handleIntentOrLoadDefault(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntentOrLoadDefault(intent);
    }

    private void handleIntentOrLoadDefault(Intent intent) {
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && ("https".equals(data.getScheme()) || "http".equals(data.getScheme()))) {
            webView.loadUrl(data.toString());
            return;
        }
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String targetUrl = prefs.getString(KEY_SERVER_URL, DEFAULT_WEB_URL);
        if (targetUrl == null || targetUrl.trim().isEmpty()) {
            targetUrl = DEFAULT_WEB_URL;
        }
        webView.loadUrl(targetUrl);
    }

    private void promptServerUrl() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setText(prefs.getString(KEY_SERVER_URL, DEFAULT_WEB_URL));

        new AlertDialog.Builder(this)
            .setTitle(R.string.server_url_prompt)
            .setView(input)
            .setPositiveButton("Connect", (dialog, which) -> {
                String url = input.getText().toString().trim();
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    url = DEFAULT_WEB_URL;
                }
                prefs.edit().putString(KEY_SERVER_URL, url).apply();
                webView.loadUrl(url);
                Toast.makeText(MainActivity.this, "Connected to server", Toast.LENGTH_SHORT).show();
            })
            .setNeutralButton("Offline Mode", (dialog, which) -> webView.loadUrl(OFFLINE_FALLBACK))
            .setNegativeButton("Cancel", null)
            .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    public class CricPulseJsBridge {
        @JavascriptInterface
        public void shareScore(String summaryText) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, summaryText);
                startActivity(Intent.createChooser(send, "Share Cricket Score"));
            });
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "1.0.0";
        }
    }
}
