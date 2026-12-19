package com.dailytask.app

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.View
import android.widget.TextView
import androidx.webkit.WebViewAssetLoader

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var offlineView: TextView
    private lateinit var assetLoader: WebViewAssetLoader

    companion object {
        // The complete web app is packaged in the APK. This HTTPS-style local origin
        // supports browser storage APIs without depending on GitHub Pages.
        private const val HOME_URL = "https://appassets.androidplatform.net/assets/www/index.html"
        private const val ASSET_HOST = "appassets.androidplatform.net"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this)
        offlineView = TextView(this).apply {
            text = "Daily Task\n\nAplikasi lokal tidak dapat dibuka. Tutup lalu buka kembali aplikasi."
            textSize = 16f
            setTextColor(0xFFE8EEE9.toInt())
            setBackgroundColor(0xFF101412.toInt())
            gravity = android.view.Gravity.CENTER
            setPadding(32, 32, 32, 32)
            setOnClickListener { showApp() }
            visibility = View.GONE
        }

        val container = android.widget.FrameLayout(this)
        container.addView(webView, android.widget.FrameLayout.LayoutParams(-1, -1))
        container.addView(offlineView, android.widget.FrameLayout.LayoutParams(-1, -1))
        setContentView(container)

        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadsImagesAutomatically = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportMultipleWindows(false)
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }

        webView.webChromeClient = WebChromeClient()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null

                // Serve app files from the APK using a secure local origin.
                if (uri.host == ASSET_HOST) {
                    return assetLoader.shouldInterceptRequest(uri)
                }

                // These two runtime libraries are bundled into the APK so the
                // interface and Supabase client can initialize without a network.
                return when {
                    uri.host == "cdn.tailwindcss.com" ->
                        WebResourceResponse("application/javascript", "UTF-8", assets.open("vendor/tailwindcss.js"))
                    uri.host == "cdn.jsdelivr.net" && uri.path?.startsWith("/npm/@supabase/supabase-js@2") == true ->
                        WebResourceResponse("application/javascript", "UTF-8", assets.open("vendor/supabase.js"))
                    else -> null
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                if (uri.host == ASSET_HOST) return false
                return when (uri.scheme) {
                    "https", "http" -> false
                    else -> {
                        try { startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, uri)) }
                        catch (_: Exception) { }
                        true
                    }
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    webView.visibility = View.GONE
                    offlineView.visibility = View.VISIBLE
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                webView.visibility = View.VISIBLE
                offlineView.visibility = View.GONE
            }
        }

        if (savedInstanceState == null) showApp() else webView.restoreState(savedInstanceState)
    }

    private fun showApp() {
        offlineView.visibility = View.GONE
        webView.visibility = View.VISIBLE
        webView.loadUrl(HOME_URL)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        webView.saveState(outState)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android")
    override fun onBackPressed() {
        if (::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    override fun onDestroy() {
        if (::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
