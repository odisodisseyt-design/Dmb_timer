package com.example.ui.components

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.IOException

const val ASSET_DIR_POST_VVN = "vvn_game"
const val ASSET_DIR_NIGHT_WATCH = "sumerechnyy_dozor"
const val ASSET_DIR_KPP_PODRYV = "kpp_podryv"

private const val VIRTUAL_HOST = "appassets.androidplatform.net"
private const val BRIDGE_NAME = "AndroidBridge"

fun hasBundledPillowfortGame(context: Context, assetDir: String = ASSET_DIR_POST_VVN): Boolean {
    val safeDir = assetDir.trim('/')
    return runCatching {
        context.assets.open("$safeDir/index.html").use { true }
    }.getOrDefault(false)
}

private class PillowfortJsBridge(
    private val onRoundComplete: (score: Int, intercepted: Int) -> Unit,
    private val onExit: () -> Unit,
) {
    private val mainHandler = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun onRoundComplete(score: Int, interceptedCount: Int) {
        val safeScore = score.coerceIn(0, 100_000)
        val safeIntercepted = interceptedCount.coerceIn(0, 100_000)
        mainHandler.post { onRoundComplete.invoke(safeScore, safeIntercepted) }
    }

    @JavascriptInterface
    fun onExit() {
        mainHandler.post { onExit.invoke() }
    }
}

private fun mimeTypeForPath(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
    "html", "htm" -> "text/html"
    "js", "mjs" -> "application/javascript"
    "css" -> "text/css"
    "json" -> "application/json"
    "png" -> "image/png"
    "jpg", "jpeg" -> "image/jpeg"
    "gif" -> "image/gif"
    "webp" -> "image/webp"
    "svg" -> "image/svg+xml"
    "ttf" -> "font/ttf"
    "otf" -> "font/otf"
    "woff" -> "font/woff"
    "woff2" -> "font/woff2"
    "mp3" -> "audio/mpeg"
    "wav" -> "audio/wav"
    "ogg" -> "audio/ogg"
    "txt" -> "text/plain"
    else -> "application/octet-stream"
}

private fun encodingForMime(mimeType: String): String? =
    if (mimeType.startsWith("text/") || mimeType == "application/javascript" || mimeType == "application/json") {
        "utf-8"
    } else {
        null
    }

private fun interceptLocalGameAsset(
    context: Context,
    safeAssetDir: String,
    url: Uri?,
): WebResourceResponse {
    if (url == null || url.scheme != "https" || url.host != VIRTUAL_HOST) {
        return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
    }

    val rawPath = url.path.orEmpty()
    if (rawPath == "/favicon.ico") {
        return WebResourceResponse("image/x-icon", null, 204, "No Content", emptyMap(), null)
    }

    val expectedPrefix = "/assets/$safeAssetDir/"
    if (!rawPath.startsWith(expectedPrefix) ||
        rawPath.contains("..") ||
        rawPath.contains('\\') ||
        rawPath.contains('\u0000')
    ) {
        Log.w("PillowfortGame", "Blocked asset request: $url")
        return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
    }

    val relativeAssetPath = rawPath.removePrefix("/assets/")
    return try {
        val stream = context.assets.open(relativeAssetPath)
        val mime = mimeTypeForPath(relativeAssetPath)
        WebResourceResponse(
            mime,
            encodingForMime(mime),
            200,
            "OK",
            mapOf(
                "Cache-Control" to "no-cache",
                "Access-Control-Allow-Origin" to "https://$VIRTUAL_HOST",
            ),
            stream,
        )
    } catch (_: IOException) {
        Log.e("PillowfortGame", "Missing game asset: $relativeAssetPath")
        WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
    }
}

/**
 * Изолированный офлайн-контейнер для встроенных HTML5-игр из Pillowfort.
 * Все ресурсы отдаются локально из `app/src/main/assets/<assetDir>/` через
 * виртуальный HTTPS-origin, чтобы корректно работали шрифты, WebGL-текстуры и звук
 * без доступа в интернет и без ослабления политики `file://`.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PillowfortWebGameHost(
    assetDir: String,
    onRoundComplete: (score: Int, intercepted: Int) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    showNativeCloseButton: Boolean = false,
) {
    BackHandler(onBack = onClose)

    val safeDir = remember(assetDir) { assetDir.trim('/') }
    val startUrl = remember(safeDir) { "https://$VIRTUAL_HOST/assets/$safeDir/index.html" }
    val allowedOriginPrefix = remember(safeDir) { "https://$VIRTUAL_HOST/assets/$safeDir/" }
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val currentOnRoundComplete by rememberUpdatedState(onRoundComplete)
    val currentOnClose by rememberUpdatedState(onClose)

    val webView = remember(safeDir) {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(android.graphics.Color.parseColor("#0D101B"))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true // сохранение локального рекорда мини-игры
                allowFileAccess = false
                allowContentAccess = false
                databaseEnabled = false
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_NO_CACHE
                useWideViewPort = true
                loadWithOverviewMode = true
                builtInZoomControls = false
                displayZoomControls = false
                setSupportZoom(false)
            }

            addJavascriptInterface(
                PillowfortJsBridge(
                    onRoundComplete = { score, intercepted -> currentOnRoundComplete(score, intercepted) },
                    onExit = { currentOnClose() },
                ),
                BRIDGE_NAME,
            )

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                    consoleMessage?.let { msg ->
                        if (msg.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                            Log.e("PillowfortGame", "[${safeDir}] ${msg.message()} (${msg.sourceId()}:${msg.lineNumber()})")
                        }
                    }
                    return true
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): Boolean {
                    val target = request?.url?.toString().orEmpty()
                    return !target.startsWith(allowedOriginPrefix)
                }

                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): WebResourceResponse? {
                    val url = request?.url
                    val scheme = url?.scheme
                    if (scheme == "data" || scheme == "blob") {
                        return null
                    }
                    return interceptLocalGameAsset(context, safeDir, url)
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?,
                ) {
                    Log.e("PillowfortGame", "Load error ${error?.errorCode}: ${error?.description} for ${request?.url}")
                }
            }

            loadUrl(startUrl)
        }
    }

    DisposableEffect(webView, lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> {
                    webView.onPause()
                    webView.pauseTimers()
                }
                Lifecycle.Event.ON_RESUME -> {
                    webView.resumeTimers()
                    webView.onResume()
                }
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            webView.resumeTimers()
            webView.removeJavascriptInterface(BRIDGE_NAME)
            webView.stopLoading()
            webView.destroy()
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF0D101B))
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .testTag("pillowfort_web_game_host"),
    ) {
        AndroidView(
            factory = { webView },
            modifier = Modifier.fillMaxSize(),
        )

        if (showNativeCloseButton) {
            IconButton(
                onClick = onClose,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp)
                    .size(48.dp)
                    .clip(CircleShape)
                    .background(Color(0xAA0D101B))
                    .border(1.dp, Color(0x55E4E9F2), CircleShape)
                    .testTag("pillowfort_close_button"),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Close,
                    contentDescription = "Выйти из мини-игры",
                    tint = Color(0xFFE4E9F2),
                    modifier = Modifier.size(22.dp),
                )
            }
        }
    }
}
