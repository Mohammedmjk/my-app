package app.misbah.reader

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.KeyEvent
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.Locale
import org.json.JSONObject

/**
 * Single-activity shell around the bundled reader.
 *
 * The whole web app (book text, nine MP3 recordings, fonts) ships in
 * `assets/www`. It is served to the WebView from a private virtual origin so
 * that `fetch()` of the audio manifest works, and nothing ever touches the
 * network. Reading aloud goes through [AndroidTts], which mirrors the bridge
 * the web app expects (`window.AndroidTts` + `window.__misbahTtsEvent`).
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var ttsLanguageOk = false
    private var pendingIndex = -1

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        webView.setBackgroundColor(PAPER)
        setContentView(webView)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            window.statusBarColor = PAPER
            window.navigationBarColor = PAPER
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        }

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
        }

        webView.addJavascriptInterface(TtsBridge(), "AndroidTts")
        webView.webViewClient = AssetClient()
        initTts()
        webView.loadUrl("https://$ASSET_HOST/index.html")
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        tts = null
        webView.destroy()
        super.onDestroy()
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            webView.evaluateJavascript("window.__misbahBack ? window.__misbahBack() : false") { result ->
                if (result != "true") finish()
            }
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    // ---------------------------------------------------------------- assets

    private inner class AssetClient : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            val url = request.url
            if (url.host != ASSET_HOST) return null

            var path = url.path.orEmpty().trimStart('/')
            if (path.isEmpty()) path = "index.html"

            return try {
                val stream = assets.open("www/$path", android.content.res.AssetManager.ACCESS_STREAMING)
                WebResourceResponse(
                    mimeOf(path),
                    if (isText(path)) "utf-8" else null,
                    200,
                    "OK",
                    mapOf("Cache-Control" to "public, max-age=86400"),
                    stream
                )
            } catch (error: IOException) {
                WebResourceResponse(
                    "text/plain",
                    "utf-8",
                    404,
                    "Not Found",
                    emptyMap(),
                    ByteArrayInputStream(ByteArray(0))
                )
            }
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            return request.url.host != ASSET_HOST
        }
    }

    // ------------------------------------------------------------------- tts

    private fun initTts() {
        tts = TextToSpeech(this) { status ->
            val engine = tts
            if (status != TextToSpeech.SUCCESS || engine == null) {
                ttsReady = false
                ttsLanguageOk = false
                return@TextToSpeech
            }

            val arabic = engine.setLanguage(Locale("ar", "SA"))
            if (arabic == TextToSpeech.LANG_MISSING_DATA || arabic == TextToSpeech.LANG_NOT_SUPPORTED) {
                val fallback = engine.setLanguage(Locale("ar"))
                ttsLanguageOk = fallback != TextToSpeech.LANG_MISSING_DATA &&
                    fallback != TextToSpeech.LANG_NOT_SUPPORTED
            } else {
                ttsLanguageOk = true
            }

            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) = Unit

                override fun onDone(utteranceId: String?) {
                    emit("done", pendingIndex, null)
                }

                @Deprecated("Required by the platform on API 21-24")
                override fun onError(utteranceId: String?) {
                    emit("error", pendingIndex, "تعذّرت القراءة الصوتية لهذا المقطع.")
                }

                override fun onError(utteranceId: String?, errorCode: Int) {
                    emit("error", pendingIndex, "تعذّرت القراءة الصوتية لهذا المقطع.")
                }
            })

            ttsReady = true
            emit("ready", -1, null)
        }
    }

    private fun emit(event: String, index: Int, message: String?) {
        val payload = JSONObject.quote(message ?: "")
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__misbahTtsEvent && window.__misbahTtsEvent('$event', $index, $payload)",
                null
            )
        }
    }

    private inner class TtsBridge {
        @JavascriptInterface
        fun isAvailable(): Boolean = ttsReady && ttsLanguageOk

        @JavascriptInterface
        fun speak(text: String, index: Int) {
            runOnUiThread {
                val engine = tts
                if (engine == null || !ttsReady || !ttsLanguageOk) {
                    emit("error", index, "لا يتوفر محرّك قراءة عربية على هذا الجهاز.")
                    return@runOnUiThread
                }
                pendingIndex = index
                val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1f) }
                } else {
                    null
                }
                val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, mode, "misbah-$index")
                if (result != TextToSpeech.SUCCESS) {
                    emit("error", index, "تعذّرت القراءة الصوتية لهذا المقطع.")
                }
            }
        }

        @JavascriptInterface
        fun stop() {
            runOnUiThread { tts?.stop() }
        }

        @JavascriptInterface
        fun setRate(rate: Float) {
            runOnUiThread { tts?.setSpeechRate(rate.coerceIn(0.5f, 2f)) }
        }
    }

    private companion object {
        const val ASSET_HOST = "appassets.androidplatform.net"
        const val PAPER = 0xFFF7F0E3.toInt()

        fun isText(path: String): Boolean =
            path.endsWith(".html") || path.endsWith(".js") || path.endsWith(".css") ||
                path.endsWith(".json") || path.endsWith(".svg")

        fun mimeOf(path: String): String = when {
            path.endsWith(".html") -> "text/html"
            path.endsWith(".js") -> "application/javascript"
            path.endsWith(".css") -> "text/css"
            path.endsWith(".json") -> "application/json"
            path.endsWith(".mp3") -> "audio/mpeg"
            path.endsWith(".woff2") -> "font/woff2"
            path.endsWith(".woff") -> "font/woff"
            path.endsWith(".ttf") -> "font/ttf"
            path.endsWith(".png") -> "image/png"
            path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
            path.endsWith(".svg") -> "image/svg+xml"
            path.endsWith(".ico") -> "image/x-icon"
            path.endsWith(".webmanifest") -> "application/manifest+json"
            else -> "application/octet-stream"
        }
    }
}
