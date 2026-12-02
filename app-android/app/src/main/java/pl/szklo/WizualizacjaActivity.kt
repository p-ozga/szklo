package pl.szklo

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.util.Base64
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import pl.szklo.audio.AudioHub
import pl.szklo.audio.FalaSystemowa
import pl.szklo.core.NativeEngine
import pl.szklo.ui.backside.ADRES_WIZ
import pl.szklo.ui.backside.TAG_WIZ
import pl.szklo.ui.backside.TylkoZasoby
import pl.szklo.ui.backside.opiszStanWizualizacji

/**
 * Wizualizacja na pełnym ekranie: zwykły WebView jako jedyna treść okna – bez Compose, bez obrotu karty i bez
 * przycinania rogów. W takim układzie Android składa obraz WebGL tak samo jak w każdej przeglądarce; wewnątrz
 * obracanej, przycinanej karty część telefonów pokazywała czarny prostokąt, choć strona rysowała.
 *
 * Dźwięk: fala rdzenia (odtwarzacz Szkła, Spotify Connect), a gdy użytkownik zgodził się na „Muzyka z innych aplikacji”
 * – systemowy podgląd fali ([FalaSystemowa]). Pod obrazem przez pierwsze sekundy widać krótką diagnostykę (zostaje
 * w dzienniku aplikacji). Stuknięcie obrazu zmienia preset (obsługuje strona), „Wstecz” zamyka.
 */
class WizualizacjaActivity : ComponentActivity() {
    private var web: WebView? = null
    private lateinit var napis: TextView
    private var blad: String? = null
    private lateinit var zezwol: Button

    // zgoda na podgląd dźwięku innych aplikacji – po udzieleniu wizualizacja zaczyna ich słuchać od razu
    private val pytanie = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        Log.i(TAG_WIZ, "zgoda na podgląd dźwięku innych aplikacji: $ok")
        if (ok) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("inne", true).apply()
            recreate()
        }
    }

    private fun maZgode() = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /** Słuchać innych aplikacji: zgoda Androida + użytkownik tego nie wyłączył na karcie (domyślnie tak). */
    private fun inneAplikacje() = maZgode() && getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("inne", true)

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
        val inne = inneAplikacje()

        val w = WebView(this).apply {
            setBackgroundColor(Color.BLACK)
            settings.javaScriptEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = true
            webViewClient = TylkoZasoby { t -> pokazBlad(t) }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                    val t = "${m.messageLevel()} ${m.message()} (${m.sourceId().substringAfterLast('/')}:${m.lineNumber()})"
                    if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG_WIZ, t) else Log.i(TAG_WIZ, t)
                    return true
                }
            }
        }
        napis = TextView(this).apply {
            setTextColor(Color.argb(220, 255, 255, 255))
            setBackgroundColor(Color.argb(150, 0, 0, 0))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            text = "Wczytywanie wizualizacji…"
        }
        zezwol = Button(this).apply {
            text = "Słuchaj muzyki z innych aplikacji"
            visibility = Button.GONE
            setOnClickListener { pytanie.launch(Manifest.permission.RECORD_AUDIO) }
        }
        val dol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(150, 0, 0, 0))
            addView(napis)
            addView(zezwol, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        }
        napis.setBackgroundColor(Color.TRANSPARENT)
        val ramka = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            addView(w, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            addView(dol, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
        }
        val p = (12 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(ramka) { _, ins ->
            val b = ins.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            dol.setPadding(b.left + p, p, b.right + p, b.bottom + p)
            ins
        }
        setContentView(ramka)
        w.post {
            Log.i(
                TAG_WIZ,
                "pełny ekran: WebView ${WebView.getCurrentWebViewPackage()?.let { "${it.packageName} ${it.versionName}" } ?: "?"}, " +
                    "sprzętowe przyspieszenie: ${w.isHardwareAccelerated}, widok ${w.width}×${w.height}",
            )
        }
        web = w
        w.loadUrl(ADRES_WIZ)

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { karm(w, inne) }
        }
    }

    /** Pętla ok. 30 razy na sekundę: fala do strony, raz na sekundę stan strony do dziennika i (na początku) na ekran. */
    private suspend fun karm(w: WebView, inneAplikacje: Boolean) {
        val bufor = ByteArray(NativeEngine.SCOPE_BYTES)
        val fala = if (inneAplikacje) FalaSystemowa(this) else null
        val podglad = fala?.otworz() ?: false
        val opisZrodel = when {
            fala != null -> "inne aplikacje (podgląd: ${if (podglad) fala.opis else "niedostępny – ${fala.blad}"})"
            maZgode() -> "inne aplikacje wyłączone na karcie"
            else -> "inne aplikacje bez zgody Androida"
        }
        Log.i(TAG_WIZ, "źródła: Szkło + $opisZrodel")
        val start = System.currentTimeMillis()
        var bezDzwieku = 0
        var licznik = 0
        var ostDiag = ""
        var zrodlo = ""
        try {
            while (kotlin.coroutines.coroutineContext.isActive && web === w) {
                if (licznik++ % 30 == 0) {
                    w.evaluateJavascript("JSON.stringify(window.SzkloWiz&&SzkloWiz.stan?SzkloWiz.stan():null)") { wynik ->
                        val t = opiszStanWizualizacji(wynik)
                        val doDziennika = t.replace(Regex("""klatki \d+"""), "klatki …")
                        if (doDziennika != ostDiag) {
                            ostDiag = doDziennika
                            Log.i(TAG_WIZ, "stan: $t (${wynik.take(300)})")
                        }
                        if (blad == null) {
                            // bez zgody i bez dźwięku Szkła: napis i przycisk zostają, dopóki coś nie zagra
                            val prosba = !maZgode() && bezDzwieku > 60
                            // telefon gra, a podgląd milczy: wskazówka zostaje na ekranie, dopóki dźwięk nie dotrze
                            val gluchy = fala?.gluchy == true && bezDzwieku > 60
                            val widac = prosba || gluchy || System.currentTimeMillis() - start < POKAZ_DIAG_MS
                            napis.text = "$zrodlo\nDiagnostyka: $t"
                            zezwol.visibility = if (prosba) Button.VISIBLE else Button.GONE
                            (napis.parent as? ViewGroup)?.visibility = if (widac) ViewGroup.VISIBLE else ViewGroup.GONE
                        }
                    }
                }
                // silnik Szkła działający w ciszy (np. czekający odbiornik Spotify Connect) daje płaską falę – to nie dźwięk
                val skad = when {
                    AudioHub.readScope(bufor) && glosna(bufor) -> "Słucha: Szkło (odtwarzacz, Spotify Connect)."
                    fala != null && fala.czytaj(bufor) -> "Słucha: muzyka z innych aplikacji – ${fala.opis}."
                    else -> null
                }
                bezDzwieku = if (skad != null) 0 else bezDzwieku + 1
                if (skad != null) {
                    w.evaluateJavascript("window.szkloFala&&szkloFala('${Base64.encodeToString(bufor, Base64.NO_WRAP)}')", null)
                }
                val z = skad ?: when {
                    fala != null && fala.sesja == -1 -> "Android nie udostępnił podglądu dźwięku innych aplikacji (${fala.blad ?: "brak"}) – spokojny ruch."
                    fala != null && fala.gluchy ->
                        "Telefon gra, ale Android nie daje Szkłu podglądu tej muzyki – spokojny ruch. Sprawdź w szybkich ustawieniach " +
                            "telefonu, czy „Dostęp do mikrofonu” nie jest wyłączony: Android blokuje wtedy także podgląd muzyki " +
                            "(Szkło mikrofonu nie używa – czyta tylko to, co gra telefon)."
                    fala != null -> "Nic nie słychać (${fala.opis}) – spokojny ruch."
                    maZgode() -> "Nie słychać Szkła – spokojny ruch. Słuchanie innych aplikacji jest wyłączone na karcie „Wizualizacja”."
                    else -> "Nie słychać Szkła – spokojny ruch. Gdy muzyka gra w innej aplikacji (np. Spotify), stuknij przycisk poniżej."
                }
                if (z != zrodlo) {
                    zrodlo = z
                    Log.i(TAG_WIZ, "źródło: $z")
                }
                delay(33)
            }
        } finally {
            Log.i(TAG_WIZ, "przerwa/koniec: $ostDiag")
            AudioHub.scopeOff()
            fala?.zamknij()
        }
    }

    private fun pokazBlad(t: String) {
        blad = t
        // awaria silnika: widoku już nie wolno używać
        web?.let { w ->
            web = null
            (w.parent as? ViewGroup)?.removeView(w)
            runCatching { w.destroy() }
        }
        napis.visibility = TextView.VISIBLE
        napis.text = "Wizualizacja nie działa: $t.\nSzczegóły są w dzienniku aplikacji (karta „Dziennik aplikacji” → „Wyślij dziennik”)."
    }

    override fun onResume() {
        super.onResume()
        web?.onResume()
    }

    override fun onPause() {
        web?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        web?.let { w ->
            web = null
            (w.parent as? ViewGroup)?.removeView(w)
            runCatching { w.destroy() }
        }
        super.onDestroy()
    }

    /** Czy w fali jest dźwięk (bajty wokół 128; cisza = same 128). */
    private fun glosna(b: ByteArray): Boolean {
        for (x in b) if (kotlin.math.abs((x.toInt() and 0xFF) - 128) >= 2) return true
        return false
    }

    companion object {
        const val EXTRA_INNE = "inne_aplikacje"
        const val PREFS = "szklo_wizualizacja"
        private const val POKAZ_DIAG_MS = 12_000L
    }
}
