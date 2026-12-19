package com.dailytask.app

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.View
import android.widget.TextView

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private lateinit var offlineView: TextView

    companion object {
        private const val HOME_URL = "https://nadiinlove22-star.github.io/dailytask-update-/"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        offlineView = TextView(this).apply {
            text = "Daily Task\n\nTidak dapat terhubung ke internet. Periksa koneksi lalu ketuk untuk mencoba lagi."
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
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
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
