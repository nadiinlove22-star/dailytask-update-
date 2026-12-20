package com.dailytask.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.os.Bundle
import android.net.Uri
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.ValueCallback
import android.provider.MediaStore
import android.widget.Toast
import android.view.View
import android.widget.TextView
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.Base64
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.zip.ZipInputStream

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private val fileChooserRequestCode = 7301
    private lateinit var offlineView: TextView
    private lateinit var assetLoader: WebViewAssetLoader
    private val mainHandler = Handler(Looper.getMainLooper())
    private val updateExecutor = Executors.newSingleThreadExecutor()
    private val updatePrefs by lazy { getSharedPreferences("daily_task_ota", MODE_PRIVATE) }
    // App-owned storage is created under Android/data/<package>/files/daily-task
    // when available, with an internal-private fallback and no broad permission.
    // User records remain in IndexedDB/Supabase.
    private lateinit var appStorageRoot: File
    private lateinit var appCacheDir: File
    private lateinit var appBackupDir: File
    private lateinit var appResourceDir: File
    private val otaRoot by lazy { File(appStorageRoot, "web-ota") }
    private val activeWebDir by lazy { File(otaRoot, "active") }
    private val backupWebDir by lazy { File(appBackupDir, "ota-previous") }
    @Volatile private var pendingUpdateVersion: String? = null
    @Volatile private var rollbackInProgress = false
    @Volatile private var lastUpdateCheckAt = 0L
    @Volatile private var startupTasksQueued = false
    // Set when Chromium's renderer process exits; the Activity must recreate its WebView.
    private var rendererGone = false

    companion object {
        private const val HOME_URL = "https://appassets.androidplatform.net/assets/www/index.html"
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val OTA_MANIFEST_URL =
            "https://github.com/nadiinlove22-star/dailytask-update-/releases/download/ota-latest/ota-manifest.json"
        private const val MAX_PACKAGE_BYTES = 50L * 1024L * 1024L
        private const val KEY_RENDERER_RECOVERY = "daily_task_renderer_recovery"
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Storage/cache are optional accelerators. If external app storage fails,
        // fall back to internal app storage and keep APK assets usable.
        runCatching { initializeAppStorage() }.onFailure { error ->
            android.util.Log.e("DailyTaskStorage", "Inisialisasi penyimpanan gagal; memakai penyimpanan internal.", error)
            initializeInternalStorageFallback()
        }

        val apkAssets = WebViewAssetLoader.AssetsPathHandler(this)
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.PathHandler { path ->
                serveAppAsset(path, apkAssets)
            })
            .build()

        // Configure the WebView as the single, hardware-accelerated app surface.
        // Keeping the renderer at important priority reduces background renderer
        // eviction on lower-memory Android devices.
        webView = WebView(this).apply {
            setBackgroundColor(android.graphics.Color.rgb(16, 20, 18))
            overScrollMode = View.OVER_SCROLL_NEVER
        }
        // Keep Chromium's renderer important while the app is visible. This is
        // API 26+; older devices keep the platform default.
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true)
        }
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
            setAcceptThirdPartyCookies(webView, false)
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadsImagesAutomatically = true
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        webView.addJavascriptInterface(ReportDownloadBridge(), "DailyTaskNative")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.fileChooserCallback?.onReceiveValue(null)
                this@MainActivity.fileChooserCallback = filePathCallback
                // Respect the HTML input's accept filter. Previously this chooser
                // forced Excel/CSV MIME types, which made image files appear disabled.
                val acceptedTypes = (fileChooserParams?.acceptTypes ?: emptyArray())
                    .map { it.trim().lowercase() }
                    .filter { it.contains("/") && !it.startsWith("application/octet-stream") }
                    .distinct()
                    .toTypedArray()
                val chooserMime = when {
                    acceptedTypes.isEmpty() -> "*/*"
                    acceptedTypes.size == 1 && acceptedTypes[0].endsWith("/*") -> acceptedTypes[0]
                    else -> "*/*"
                }
                val allowMultiple = fileChooserParams?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE
                return try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = chooserMime
                        if (chooserMime == "*/*" && acceptedTypes.isNotEmpty()) {
                            putExtra(Intent.EXTRA_MIME_TYPES, acceptedTypes)
                        }
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivityForResult(intent, fileChooserRequestCode)
                    true
                } catch (documentError: Exception) {
                    try {
                        val fallback = Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = chooserMime
                            if (chooserMime == "*/*" && acceptedTypes.isNotEmpty()) {
                                putExtra(Intent.EXTRA_MIME_TYPES, acceptedTypes)
                            }
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        startActivityForResult(
                            Intent.createChooser(fallback, "Pilih file"),
                            fileChooserRequestCode
                        )
                        true
                    } catch (fallbackError: Exception) {
                        android.util.Log.e("DailyTaskImport", "Tidak bisa membuka pemilih file", fallbackError)
                        Toast.makeText(this@MainActivity, "Pemilih file tidak dapat dibuka di perangkat ini.", Toast.LENGTH_LONG).show()
                        this@MainActivity.fileChooserCallback?.onReceiveValue(null)
                        this@MainActivity.fileChooserCallback = null
                        false
                    }
                }
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return null
                if (uri.host == ASSET_HOST) return assetLoader.shouldInterceptRequest(uri)

                return when {
                    uri.host == "cdn.tailwindcss.com" ->
                        runCatching {
                            WebResourceResponse("application/javascript", "UTF-8", assets.open("vendor/tailwindcss.js"))
                        }.onFailure {
                            // A missing optional bundled copy must never crash the Activity.
                            // Returning null lets WebView request the original CDN URL.
                            android.util.Log.w("DailyTaskAssets", "Bundled Tailwind asset tidak tersedia; memakai CDN.", it)
                        }.getOrNull()
                    uri.host == "cdn.jsdelivr.net" && uri.path == "/npm/@supabase/supabase-js@2.120.1" ->
                        runCatching {
                            WebResourceResponse("application/javascript", "UTF-8", assets.open("vendor/supabase.js"))
                        }.onFailure {
                            // Keep the WebView alive and fall back to the original CDN request.
                            android.util.Log.w("DailyTaskAssets", "Bundled Supabase asset tidak tersedia; memakai CDN.", it)
                        }.getOrNull()
                    else -> null
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                if (uri.host == ASSET_HOST && uri.scheme == "https") return false
                // Never render arbitrary websites inside the privileged WebView:
                // the native JavaScript bridge must only be reachable by our app shell.
                if (uri.scheme == "https") {
                    try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) { }
                    return true
                }
                if (uri.scheme == "http") return true
                try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) { }
                return true
            }

            override fun onReceivedError(
                view: WebView?, request: WebResourceRequest?, error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    if (pendingUpdateVersion != null && !rollbackInProgress) {
                        rollbackToPreviousVersion()
                    } else {
                        webView.visibility = View.GONE
                        offlineView.visibility = View.VISIBLE
                    }
                }
            }

            override fun onRenderProcessGone(
                view: WebView?, detail: android.webkit.RenderProcessGoneDetail?
            ): Boolean {
                rendererGone = true
                val didCrash = detail?.didCrash() ?: true
                val priority = detail?.rendererPriorityAtExit() ?: -1
                android.util.Log.e(
                    "DailyTaskWebView",
                    "WebView renderer berhenti; didCrash=$didCrash priorityAtExit=$priority. Memulihkan Activity."
                )
                view?.let { deadView ->
                    (deadView.parent as? android.view.ViewGroup)?.removeView(deadView)
                    deadView.stopLoading()
                    deadView.destroy()
                }
                if (::offlineView.isInitialized) {
                    offlineView.text = "Daily Task sedang memulihkan tampilan… Data tersimpan tetap aman."
                    offlineView.visibility = View.VISIBLE
                }
                if (!isFinishing && !isDestroyed) {
                    mainHandler.postDelayed({
                        if (!isFinishing && !isDestroyed) recreate()
                    }, 500L)
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                webView.visibility = View.VISIBLE
                offlineView.visibility = View.GONE
                // Keep resource mirroring disabled: it is unnecessary for the WebView
                // asset loader and was part of the earlier low-memory startup risk.
                // OTA runs only after the first page has been visible for 45 seconds,
                // outside the critical startup path, on the existing background executor.
                if (!startupTasksQueued) {
                    startupTasksQueued = true
                    android.util.Log.i("DailyTaskStartup", "Halaman pertama tampil; OTA dijadwalkan setelah startup stabil.")
                    mainHandler.postDelayed({
                        if (!isFinishing && !isDestroyed && ::webView.isInitialized &&
                            webView.visibility == View.VISIBLE) {
                            checkForOtaUpdate()
                        }
                    }, 45_000L)
                }
                pendingUpdateVersion?.let { version ->
                    updatePrefs.edit().putString("active_version", version).remove("failed_version").apply()
                    pendingUpdateVersion = null
                    backupWebDir.deleteRecursively()
                }
            }
        }

        if (savedInstanceState == null || savedInstanceState.getBoolean(KEY_RENDERER_RECOVERY, false)) showApp()
        else webView.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized && !rendererGone) {
            runCatching { webView.onResume(); webView.resumeTimers() }
                .onFailure { android.util.Log.w("DailyTaskWebView", "WebView gagal resume; Activity akan dipulihkan.", it) }
        }
    }

    override fun onPause() {
        if (::webView.isInitialized && !rendererGone) {
            runCatching { webView.onPause(); webView.pauseTimers() }
                .onFailure { android.util.Log.w("DailyTaskWebView", "WebView gagal pause.", it) }
        }
        super.onPause()
    }

    /**
     * Prepare the app-private directory layout. No external-storage permission is
     * required and Android removes these files only when the app is uninstalled
     * or its app data is cleared.
     */
    private fun initializeAppStorage() {
        val externalBase = getExternalFilesDir(null)
        val candidates = listOfNotNull(
            externalBase?.let { File(it, "daily-task") },
            File(filesDir, "daily-task")
        ).distinct()

        var selectedRoot: File? = null
        var lastError: Exception? = null
        for (candidate in candidates) {
            try {
                val cache = File(candidate, "cache")
                val backup = File(candidate, "backup")
                val candidateOtaRoot = File(candidate, "web-ota")
                val candidateResources = File(candidate, "resources")
                listOf(
                    candidate, cache, backup, candidateOtaRoot, candidateResources,
                    File(candidateResources, "layout"), File(candidateResources, "themes"),
                    File(candidateResources, "icons"), File(candidateResources, "fonts")
                ).forEach { directory ->
                    if (!directory.exists() && !directory.mkdirs()) {
                        throw IllegalStateException("Tidak bisa membuat direktori: ${directory.absolutePath}")
                    }
                    if (!directory.isDirectory) {
                        throw IllegalStateException("Lokasi bukan direktori: ${directory.absolutePath}")
                    }
                }
                selectedRoot = candidate
                break
            } catch (error: Exception) {
                lastError = error
                android.util.Log.w("DailyTaskStorage", "Lokasi penyimpanan tidak tersedia: ${candidate.absolutePath}", error)
            }
        }

        val root = selectedRoot ?: throw IllegalStateException(
            "Penyimpanan privat Daily Task tidak dapat disiapkan.",
            lastError
        )
        appStorageRoot = root
        appCacheDir = File(root, "cache")
        appBackupDir = File(root, "backup")
        appResourceDir = File(root, "resources")

        // Migrate existing OTA data from the previous internal layout. Copy
        // individual directories into the already-created destination root, then
        // remove the old source only after a successful copy.
        val legacyOtaRoot = File(filesDir, "web-ota")
        val legacyBackup = File(File(filesDir, "daily-task/backup"), "ota-previous")
        val migrations = listOf(
            legacyBackup to backupWebDir,
            File(legacyOtaRoot, "active") to activeWebDir,
            File(legacyOtaRoot, "previous") to backupWebDir
        )
        migrations.forEach { (source, destination) ->
            if (source.isDirectory && !destination.exists() &&
                source.canonicalPath != destination.canonicalPath) {
                try {
                    source.copyRecursively(destination, overwrite = false)
                    source.deleteRecursively()
                } catch (error: Exception) {
                    android.util.Log.w(
                        "DailyTaskStorage",
                        "Data lama tetap dipertahankan di ${source.absolutePath}",
                        error
                    )
                }
            }
        }

        android.util.Log.i(
            "DailyTaskStorage",
            "Penyimpanan privat siap: root=${appStorageRoot.absolutePath}, cache=${appCacheDir.exists()}, backup=${appBackupDir.exists()}"
        )
    }

    private fun initializeInternalStorageFallback() {
        val root = File(filesDir, "daily-task")
        appStorageRoot = root
        appCacheDir = File(root, "cache")
        appBackupDir = File(root, "backup")
        appResourceDir = File(root, "resources")
        listOf(root, appCacheDir, appBackupDir, File(root, "web-ota"), appResourceDir).forEach { dir ->
            if (!dir.exists()) dir.mkdirs()
        }
        android.util.Log.w("DailyTaskStorage", "Fallback penyimpanan internal: ${root.absolutePath}")
    }

    private fun syncBundledResources() {
        val version = BuildConfig.VERSION_NAME
        val marker = File(appResourceDir, ".bundle-version")
        if (marker.isFile && runCatching { marker.readText() }.getOrNull() == version) return

        val staging = File(appStorageRoot, "resources-staging")
        val previous = File(appStorageRoot, "resources-previous")
        try {
            staging.deleteRecursively()
            staging.mkdirs()
            copyAssetTree("", staging)
            listOf("layout", "themes", "icons", "fonts").forEach {
                File(staging, it).mkdirs()
            }
            File(staging, ".bundle-version").writeText(version)

            previous.deleteRecursively()
            if (appResourceDir.exists() && !appResourceDir.renameTo(previous)) {
                throw IllegalStateException("Tidak bisa menyiapkan resource cache lama.")
            }
            if (!staging.renameTo(appResourceDir)) {
                if (previous.exists()) previous.renameTo(appResourceDir)
                throw IllegalStateException("Tidak bisa mengaktifkan resource cache baru.")
            }
            previous.deleteRecursively()
            android.util.Log.i(
                "DailyTaskStorage",
                "Resource UI tersimpan: ${appResourceDir.absolutePath}, version=$version"
            )
        } catch (error: Exception) {
            android.util.Log.w(
                "DailyTaskStorage",
                "Resource cache tidak diperbarui; aset bawaan APK tetap digunakan.",
                error
            )
            staging.deleteRecursively()
            if (!appResourceDir.exists() && previous.exists()) previous.renameTo(appResourceDir)
        }
    }

    private fun copyAssetTree(assetPath: String, destination: File) {
        val entries = assets.list(assetPath) ?: emptyArray()
        if (entries.isNotEmpty()) {
            if (!destination.exists() && !destination.mkdirs()) {
                throw IllegalStateException("Tidak bisa membuat folder resource: ${destination.absolutePath}")
            }
            entries.forEach { name ->
                val childPath = if (assetPath.isEmpty()) name else "$assetPath/$name"
                copyAssetTree(childPath, File(destination, name))
            }
            return
        }

        val parent = destination.parentFile
        if (parent != null && !parent.exists() && !parent.mkdirs()) {
            throw IllegalStateException("Tidak bisa membuat folder: ${parent.absolutePath}")
        }
        assets.open(assetPath).use { input ->
            FileOutputStream(destination).use { output -> input.copyTo(output) }
        }
    }

    private fun serveAppAsset(path: String, apkAssets: WebViewAssetLoader.AssetsPathHandler): WebResourceResponse? {
        if (!path.startsWith("www/") || path.contains("..") || path.startsWith("/")) {
            return apkAssets.handle(path)
        }
        val relative = path.removePrefix("www/")
        val otaFile = File(activeWebDir, relative)
        val cachedFile = File(appResourceDir, path)
        val file = when {
            otaFile.isFile -> otaFile
            cachedFile.isFile -> cachedFile
            else -> return apkAssets.handle(path)
        }
        val mime = when (file.extension.lowercase()) {
            "html" -> "text/html"
            "js" -> "application/javascript"
            "css" -> "text/css"
            "json", "webmanifest" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            else -> "application/octet-stream"
        }
        return try {
            WebResourceResponse(mime, "UTF-8", FileInputStream(file))
        } catch (_: Exception) {
            apkAssets.handle(path)
        }
    }

    private fun checkForOtaUpdate() {
        val now = System.currentTimeMillis()
        if (now - lastUpdateCheckAt < 30L * 60L * 1000L) return
        lastUpdateCheckAt = now
        updateExecutor.execute {
            try {
                val manifestText = downloadText(OTA_MANIFEST_URL)
                val manifest = JSONObject(manifestText)
                val version = manifest.getString("version")
                val packageUrl = manifest.getString("package_url")
                val expectedSha = manifest.getString("sha256").lowercase()
                if (version.isBlank() || expectedSha.length != 64 ||
                    !packageUrl.startsWith("https://github.com/nadiinlove22-star/dailytask-update-/releases/download/ota-latest/")) {
                    return@execute
                }
                if (version == updatePrefs.getString("active_version", "bundled") ||
                    version == updatePrefs.getString("failed_version", null)) return@execute

                val zipFile = File(otaRoot, "update.zip")
                otaRoot.mkdirs()
                downloadToFile(packageUrl, zipFile)
                if (sha256(zipFile) != expectedSha) {
                    zipFile.delete()
                    return@execute
                }

                val staging = File(otaRoot, "staging")
                staging.deleteRecursively()
                staging.mkdirs()
                extractWebPackage(zipFile, staging)
                zipFile.delete()
                validateWebPackage(staging)

                backupWebDir.deleteRecursively()
                if (activeWebDir.exists() && !activeWebDir.renameTo(backupWebDir)) {
                    throw IllegalStateException("Tidak bisa menyiapkan cadangan versi lama.")
                }
                if (!staging.renameTo(activeWebDir)) {
                    if (backupWebDir.exists()) backupWebDir.renameTo(activeWebDir)
                    throw IllegalStateException("Tidak bisa mengaktifkan pembaruan.")
                }
                mainHandler.post {
                    // Stop the bundled page before switching the asset source so an
                    // earlier page-finished callback cannot mark the update prematurely.
                    webView.stopLoading()
                    pendingUpdateVersion = version
                    webView.clearCache(true)
                    showApp()
                }
            } catch (error: Exception) {
                lastUpdateCheckAt = 0L
                android.util.Log.w("DailyTaskOTA", "Pembaruan otomatis dilewati; versi lokal tetap dipakai.", error)
                File(otaRoot, "update.zip").delete()
                File(otaRoot, "staging").deleteRecursively()
            }
        }
    }

    private fun downloadText(address: String): String {
        val connection = (URL(address).openConnection() as HttpURLConnection).apply {
            connectTimeout = 12000
            readTimeout = 20000
            instanceFollowRedirects = true
            setRequestProperty("Cache-Control", "no-cache")
            setRequestProperty("User-Agent", "DailyTask-Android-OTA")
        }
        return try {
            connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    private fun downloadToFile(address: String, destination: File) {
        val connection = (URL(address).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "DailyTask-Android-OTA")
        }
        try {
            val length = connection.contentLengthLong
            if (length > MAX_PACKAGE_BYTES) throw IllegalStateException("Paket pembaruan terlalu besar.")
            connection.inputStream.use { input ->
                FileOutputStream(destination).use { output ->
                    val buffer = ByteArray(8192)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        if (total > MAX_PACKAGE_BYTES) throw IllegalStateException("Paket pembaruan melewati batas ukuran.")
                        output.write(buffer, 0, count)
                    }
                    output.fd.sync()
                }
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(8192)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun extractWebPackage(zipFile: File, destination: File) {
        var totalBytes = 0L
        var fileCount = 0
        ZipInputStream(BufferedInputStream(FileInputStream(zipFile))).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                val name = entry.name.removePrefix("./")
                if (entry.isDirectory) {
                    zip.closeEntry()
                    continue
                }
                if (name.startsWith("/") || name.split("/").any { it == ".." } ||
                    !(name == "index.html" || name == "manifest.json" || name == "sw.js" ||
                      name.startsWith("js/") || name.startsWith("vendor/"))) {
                    throw IllegalStateException("Isi paket pembaruan tidak valid.")
                }
                val target = File(destination, name)
                if (!target.canonicalPath.startsWith(destination.canonicalPath + File.separator)) {
                    throw IllegalStateException("Jalur paket pembaruan tidak aman.")
                }
                target.parentFile?.mkdirs()
                FileOutputStream(target).use { output ->
                    val buffer = ByteArray(8192)
                    while (true) {
                        val count = zip.read(buffer)
                        if (count < 0) break
                        totalBytes += count
                        if (totalBytes > MAX_PACKAGE_BYTES) throw IllegalStateException("Hasil ekstraksi terlalu besar.")
                        output.write(buffer, 0, count)
                    }
                }
                fileCount++
                if (fileCount > 500) throw IllegalStateException("Terlalu banyak file pembaruan.")
                zip.closeEntry()
            }
        }
    }

    private fun validateWebPackage(directory: File) {
        val required = listOf(
            "index.html", "js/config.js", "js/storage.js", "js/offline.js",
            "js/ui.js", "js/advanced.js", "js/tiktok-reports.js", "js/app.js",
            "vendor/xlsx.full.min.js"
        )
        if (required.any { !File(directory, it).isFile || File(directory, it).length() == 0L }) {
            throw IllegalStateException("Paket pembaruan tidak lengkap.")
        }
    }

    private fun rollbackToPreviousVersion() {
        if (rollbackInProgress) return
        rollbackInProgress = true
        val failedVersion = pendingUpdateVersion
        pendingUpdateVersion = null
        if (failedVersion != null) {
            updatePrefs.edit().putString("failed_version", failedVersion).apply()
        }
        activeWebDir.deleteRecursively()
        if (backupWebDir.exists()) backupWebDir.renameTo(activeWebDir)
        mainHandler.post {
            webView.visibility = View.VISIBLE
            offlineView.visibility = View.GONE
            webView.loadUrl(HOME_URL)
            rollbackInProgress = false
        }
    }


    /**
     * Receives CSV generated by the report page and saves it through Android's
     * Downloads collection. WebView cannot reliably download blob: URLs itself.
     */
    private inner class ReportDownloadBridge {
        @JavascriptInterface
        fun openTikTokLink(address: String, openBrowser: Boolean) {
            val uri = try { Uri.parse(address) } catch (_: Exception) { return }
            val host = uri.host?.lowercase() ?: return
            if (uri.scheme != "https" || !(host == "tiktok.com" || host.endsWith(".tiktok.com"))) return
            mainHandler.post {
                val intent = Intent(Intent.ACTION_VIEW, uri)
                if (openBrowser) {
                    intent.setPackage("com.android.chrome")
                    try { startActivity(intent) }
                    catch (_: Exception) {
                        try { startActivity(Intent.createChooser(Intent(Intent.ACTION_VIEW, uri), "Buka tautan")) }
                        catch (_: Exception) { Toast.makeText(this@MainActivity, "Tidak ada browser yang bisa membuka tautan ini.", Toast.LENGTH_LONG).show() }
                    }
                } else {
                    intent.setPackage("com.zhiliaoapp.musically")
                    try { startActivity(intent) }
                    catch (_: Exception) {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                            Toast.makeText(this@MainActivity, "TikTok tidak ditemukan; tautan dibuka melalui browser.", Toast.LENGTH_LONG).show()
                        } catch (_: Exception) {
                            Toast.makeText(this@MainActivity, "TikTok atau browser tidak dapat membuka tautan ini.", Toast.LENGTH_LONG).show()
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun saveCsv(base64: String, requestedName: String): Boolean {
            if (android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.Q) return false
            return try {
                val safeName = requestedName.replace(Regex("[^A-Za-z0-9._-]"), "_")
                    .let { if (it.endsWith(".csv", true)) it else "$it.csv" }
                val bytes = Base64.getDecoder().decode(base64)
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, "text/csv")
                    put(MediaStore.Downloads.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return false
                contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                    ?: throw IllegalStateException("Tidak bisa menulis file ekspor.")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                contentResolver.update(uri, values, null, null)
                mainHandler.post { Toast.makeText(this@MainActivity, "Laporan CSV tersimpan di folder Download", Toast.LENGTH_LONG).show() }
                true
            } catch (error: Exception) {
                android.util.Log.e("DailyTaskExport", "Gagal menyimpan CSV", error)
                false
            }
        }
    }

    private fun showApp() {
        if (rendererGone || isFinishing || isDestroyed) return
        offlineView.visibility = View.GONE
        webView.visibility = View.VISIBLE
        runCatching { webView.loadUrl(HOME_URL) }
            .onFailure {
                android.util.Log.e("DailyTaskWebView", "Gagal memuat ulang halaman utama.", it)
                offlineView.text = "Daily Task tidak dapat memuat tampilan. Tutup lalu buka kembali aplikasi."
                offlineView.visibility = View.VISIBLE
            }
    }

    @Deprecated("Deprecated in Android")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == fileChooserRequestCode) {
            val callback = fileChooserCallback ?: return
            fileChooserCallback = null
            val result = if (resultCode == RESULT_OK) {
                val clip = data?.clipData
                if (clip != null && clip.itemCount > 0) {
                    Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
                } else {
                    data?.data?.let { arrayOf(it) }
                }
            } else null
            callback.onReceiveValue(result)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        if (::webView.isInitialized && !rendererGone) webView.saveState(outState)
        else outState.putBoolean(KEY_RENDERER_RECOVERY, true)
        super.onSaveInstanceState(outState)
    }

    @Deprecated("Deprecated in Android")
    override fun onBackPressed() {
        if (::webView.isInitialized && !rendererGone && runCatching { webView.canGoBack() }.getOrDefault(false)) {
            runCatching { webView.goBack() }.onFailure { super.onBackPressed() }
        } else super.onBackPressed()
    }

    override fun onDestroy() {
        updateExecutor.shutdownNow()
        if (::webView.isInitialized && !rendererGone) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }
}
