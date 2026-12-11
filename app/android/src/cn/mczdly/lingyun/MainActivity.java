package cn.mczdly.lingyun;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://dancecube.mczdly.cn/?app=1&v=1.10.18";
    private static final int REQ_PERMISSIONS = 1001;
    private static final int REQ_FILE = 1002;

    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private DownloadManager downloadManager;
    private long downloadId = -1L;
    private boolean downloadCompleted = false;
    private LinearLayout downloadPanel;
    private ProgressBar downloadProgress;
    private TextView downloadLabel;
    private Button downloadAction;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(0xFF070A0F);
        getWindow().setNavigationBarColor(0xFF070A0F);

        String[] permissions;
        if (Build.VERSION.SDK_INT <= 28) {
            permissions = new String[]{
                    Manifest.permission.CAMERA,
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                    Manifest.permission.WRITE_EXTERNAL_STORAGE
            };
        } else {
            permissions = new String[]{
                    Manifest.permission.CAMERA,
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            };
        }
        requestPermissions(permissions, REQ_PERMISSIONS);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF070A0F);
        webView.setFitsSystemWindows(true);

        FrameLayout root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        downloadPanel = buildDownloadPanel();
        root.addView(downloadPanel);
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        settings.setTextZoom(100);
        settings.setUserAgentString(settings.getUserAgentString() + " LingYunApp/1.0.8");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);

        downloadManager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
        webView.addJavascriptInterface(new DownloadBridge(), "AndroidDownloader");
        webView.addJavascriptInterface(new NavBridge(), "AndroidNav");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
                String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase();
                if (("http".equals(scheme) || "https".equals(scheme)) && path.endsWith(".apk")) {
                    startDownload(uri.toString(), "lingyuntools.apk");
                    return true;
                }
                if (("http".equals(scheme) || "https".equals(scheme))
                        && (host.equals("dancecube.mczdly.cn") || host.endsWith(".mczdly.cn"))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        request.grant(request.getResources());
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE);
                    return true;
                } catch (Exception e) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("image/*");
                        startActivityForResult(Intent.createChooser(intent, "选择二维码图片"), REQ_FILE);
                        return true;
                    } catch (Exception ignored) {
                        fileCallback = null;
                        return false;
                    }
                }
            }
        });

        webView.loadUrl(APP_URL);
    }

    private LinearLayout buildDownloadPanel() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(14), dp(11), dp(14), dp(10));
        panel.setVisibility(View.GONE);
        panel.setElevation(dp(12));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFF101820);
        bg.setCornerRadius(dp(16));
        bg.setStroke(dp(1), 0xFF2A3A2A);
        panel.setBackground(bg);

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM);
        lp.setMargins(dp(12), dp(12), dp(12), dp(18));
        panel.setLayoutParams(lp);

        downloadLabel = new TextView(this);
        downloadLabel.setTextColor(Color.WHITE);
        downloadLabel.setTextSize(13);
        downloadLabel.setText("正在下载灵韵 App");
        panel.addView(downloadLabel);

        downloadProgress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        downloadProgress.setMax(100);
        downloadProgress.setProgress(0);
        LinearLayout.LayoutParams progressLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(5));
        progressLp.topMargin = dp(7);
        panel.addView(downloadProgress, progressLp);

        downloadAction = new Button(this);
        downloadAction.setText("取消");
        downloadAction.setTextSize(11);
        downloadAction.setTextColor(0xFFB6FF3B);
        downloadAction.setBackgroundColor(Color.TRANSPARENT);
        downloadAction.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (downloadCompleted) {
                    installDownloadedApk();
                } else {
                    cancelDownload();
                }
            }
        });
        panel.addView(downloadAction, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        LinearLayout.LayoutParams actionLp = (LinearLayout.LayoutParams) downloadAction.getLayoutParams();
        actionLp.gravity = Gravity.END;
        downloadAction.setLayoutParams(actionLp);
        return panel;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void startDownload(String rawUrl, String filename) {
        if (downloadManager == null) return;
        if (downloadId >= 0) {
            try {
                downloadManager.remove(downloadId);
            } catch (Exception ignored) {
            }
        }
        String url = rawUrl;
        if (url.startsWith("/")) url = "https://dancecube.mczdly.cn" + url;
        if (!url.startsWith("http://") && !url.startsWith("https://")) return;
        String safeName = (filename == null || filename.trim().isEmpty()) ? "lingyuntools.apk" : filename;
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("灵韵 App");
            request.setDescription("正在下载最新版本");
            request.setMimeType("application/vnd.android.package-archive");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeName);
            downloadId = downloadManager.enqueue(request);
            downloadCompleted = false;
            downloadPanel.setVisibility(View.VISIBLE);
            downloadLabel.setText("正在下载灵韵 App 0%");
            downloadProgress.setProgress(0);
            downloadAction.setText("取消");
            pollDownload();
        } catch (Exception e) {
            Toast.makeText(this, "下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void pollDownload() {
        if (downloadId < 0) return;
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (downloadId < 0) return;
                DownloadManager.Query query = new DownloadManager.Query();
                query.setFilterById(downloadId);
                Cursor cursor = null;
                try {
                    cursor = downloadManager.query(query);
                    if (cursor != null && cursor.moveToFirst()) {
                        int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        long done = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                        long total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        if (status == DownloadManager.STATUS_SUCCESSFUL) {
                            downloadCompleted = true;
                            downloadProgress.setProgress(100);
                            downloadLabel.setText("下载完成，点击安装");
                            downloadAction.setText("安装");
                            return;
                        }
                        if (status == DownloadManager.STATUS_FAILED) {
                            downloadLabel.setText("下载失败，请重试");
                            downloadAction.setText("关闭");
                            downloadCompleted = false;
                            return;
                        }
                        int percent = total > 0 ? (int) Math.min(99, done * 100 / total) : 0;
                        downloadProgress.setProgress(percent);
                        downloadLabel.setText("正在下载灵韵 App " + percent + "%");
                    }
                } catch (Exception ignored) {
                } finally {
                    if (cursor != null) cursor.close();
                }
                handler.postDelayed(this, 500);
            }
        }, 500);
    }

    private void cancelDownload() {
        if (downloadId >= 0) {
            try {
                downloadManager.remove(downloadId);
            } catch (Exception ignored) {
            }
        }
        downloadId = -1L;
        downloadPanel.setVisibility(View.GONE);
    }

    private void installDownloadedApk() {
        if (downloadId < 0) return;
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "请先允许安装未知应用", Toast.LENGTH_LONG).show();
            try {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(settings);
            } catch (Exception ignored) {
            }
            return;
        }
        try {
            Uri source = downloadManager.getUriForDownloadedFile(downloadId);
            if (source == null) {
                startActivity(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS));
                return;
            }
            File apk = new File(getCacheDir(), ApkProvider.FILE_NAME);
            try (InputStream input = getContentResolver().openInputStream(source);
                 OutputStream output = new FileOutputStream(apk)) {
                if (input == null) throw new IllegalStateException("empty download");
                byte[] buffer = new byte[8192];
                int read;
                while ((read = input.read(buffer)) > 0) output.write(buffer, 0, read);
            }
            Uri uri = Uri.parse("content://" + ApkProvider.AUTHORITY + "/" + ApkProvider.FILE_NAME);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法打开安装器，请到下载目录手动安装", Toast.LENGTH_LONG).show();
            try {
                startActivity(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS));
            } catch (Exception ignored) {
            }
        }
    }

    private class DownloadBridge {
        @JavascriptInterface
        public void download(String url, String filename) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    startDownload(url, filename);
                }
            });
        }
    }

    private class NavBridge {
        @JavascriptInterface
        public void navigate(String type, double lat, double lng, String name) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    openNavigation(type, lat, lng, name);
                }
            });
        }
    }

    private boolean isPackageInstalled(String packageName) {
        try {
            getPackageManager().getPackageInfo(packageName, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void openNavigation(String type, double lat, double lng, String name) {
        String packageName;
        String uri;
        String missing;
        String encodedName = Uri.encode(name == null ? "机台" : name);
        String t = type == null ? "" : type.toLowerCase();
        if ("amap".equals(t)) {
            packageName = "com.autonavi.minimap";
            uri = "androidamap://navi?sourceApplication=LingYun&poiname=" + encodedName
                    + "&lat=" + lat + "&lon=" + lng + "&dev=0&style=2";
            missing = "未安装高德地图";
        } else if ("baidu".equals(t)) {
            packageName = "com.baidu.BaiduMap";
            uri = "baidumap://map/direction?destination=" + encodedName + "|" + lat + "," + lng
                    + "&coord_type=gcj02&mode=driving&src=lingyun";
            missing = "未安装百度地图";
        } else {
            packageName = "com.apple.maps";
            uri = "maps://?daddr=" + lat + "," + lng + "&dirflg=d";
            missing = "未安装苹果地图";
        }
        if (!isPackageInstalled(packageName)) {
            Toast.makeText(this, missing, Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
            intent.setPackage(packageName);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, missing, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback == null) return;
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}









