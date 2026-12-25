package com.example.ui.components

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.viewinterop.AndroidView

private const val GAME_ASSET_PATH = "vvn_game/index.html"
private const val GAME_ASSET_URL = "file:///android_asset/vvn_game/index.html"
private const val GAME_ASSET_PREFIX = "file:///android_asset/vvn_game/"
private const val BRIDGE_NAME = "AndroidBridge"

fun hasBundledPillowfortGame(context: Context): Boolean {
    return runCatching {
        context.assets.open(GAME_ASSET_PATH).use { true }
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

/**
 * Изолированный офлайн-контейнер для встроенной HTML5-игры из Pillowfort.
 * Доступ ограничен исключительно локальными ресурсами `assets/vvn_game/`.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PillowfortWebGameHost(
    onRoundComplete: (score: Int, intercepted: Int) -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BackHandler(onBack = onClose)

    val context = LocalContext.current
    val webView = remember {
        WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setBackgroundColor(android.graphics.Color.parseColor("#0D1624"))
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = WebView.OVER_SCROLL_NEVER

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true // для localStorage внутри мини-игры
                allowFileAccess = false
                allowContentAccess = false
                databaseEnabled = false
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
                    onRoundComplete = onRoundComplete,
                    onExit = onClose,
                ),
                BRIDGE_NAME,
            )

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): Boolean {
                    val target = request?.url?.toString().orEmpty()
                    return !target.startsWith(GAME_ASSET_PREFIX)
                }

                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?,
                ): WebResourceResponse? {
                    val url = request?.url?.toString().orEmpty()
                    if (!url.startsWith(GAME_ASSET_PREFIX)) {
                        return WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), null)
                    }
                    return super.shouldInterceptRequest(view, request)
                }
            }

            loadUrl(GAME_ASSET_URL)
        }
    }

    DisposableEffect(webView) {
        onDispose {
            webView.removeJavascriptInterface(BRIDGE_NAME)
            webView.stopLoading()
            webView.destroy()
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF0D1624))
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .testTag("pillowfort_web_game_host"),
    ) {
        AndroidView(
            factory = { webView },
            modifier = Modifier.fillMaxSize(),
        )
    }
}
