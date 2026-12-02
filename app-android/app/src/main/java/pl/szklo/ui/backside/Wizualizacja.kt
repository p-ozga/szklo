package pl.szklo.ui.backside

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import pl.szklo.WizualizacjaActivity
import pl.szklo.ui.theme.SzkloType
import java.io.ByteArrayInputStream

internal const val TAG_WIZ = "SzkloWizualizacja"

/** Strona z assets/wizualizacja pod adresem https zarezerwowanym przez Androida dla zasobów aplikacji (jak WebViewAssetLoader). */
internal const val HOST_WIZ = "appassets.androidplatform.net"
internal const val ADRES_WIZ = "https://$HOST_WIZ/wizualizacja/index.html?fps=30&skala=1.25"

private val TYPY = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css", "txt" to "text/plain", "md" to "text/plain")

/**
 * Zasoby wizualizacji z assets aplikacji. Wszystko inne (sieć, pliki, inne ścieżki) dostaje odmowę – strona nie ma
 * dostępu do niczego poza własnymi plikami.
 */
internal class TylkoZasoby(private val onBlad: (String) -> Unit) : WebViewClient() {
    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
        val u = request.url
        val sciezka = u.path.orEmpty().removePrefix("/")
        if (u.scheme == "https" && u.host == HOST_WIZ && sciezka.startsWith("wizualizacja/") && !sciezka.contains("..")) {
            val typ = TYPY[sciezka.substringAfterLast('.', "")] ?: "application/octet-stream"
            return runCatching { WebResourceResponse(typ, "utf-8", view.context.assets.open(sciezka)) }
                .getOrElse {
                    Log.w(TAG_WIZ, "brak zasobu $sciezka")
                    odmowa(404, "Not Found")
                }
        }
        if (sciezka != "favicon.ico") Log.w(TAG_WIZ, "zablokowano ${u.scheme}://${u.host}${u.path}")
        return odmowa(403, "Forbidden")
    }

    private fun odmowa(kod: Int, opis: String) = WebResourceResponse("text/plain", "utf-8", kod, opis, emptyMap(), ByteArrayInputStream(ByteArray(0)))

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
        if (request.isForMainFrame) {
            Log.e(TAG_WIZ, "błąd wczytania strony: ${error.errorCode} ${error.description}")
            onBlad("nie udało się wczytać strony (${error.description})")
        }
    }

    // Bez tego awaria silnika WebView (np. sterownika grafiki przy WebGL) zamyka całą aplikację.
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        Log.e(TAG_WIZ, "silnik WebView przestał działać (awaria: ${detail.didCrash()})")
        onBlad(if (detail.didCrash()) "silnik przeglądarki systemowej (WebView) uległ awarii" else "system zamknął silnik WebView z braku pamięci")
        return true
    }
}

/** Czy wizualizacja ma słuchać także innych aplikacji (zapamiętane). */
private fun prefs(ctx: Context) = ctx.getSharedPreferences("szklo_wizualizacja", Context.MODE_PRIVATE)

/**
 * Karta wizualizacji. Obraz (strona z assets/wizualizacja, wspólna z programem na PC; silnik Butterchurn – Jordan Berg,
 * MIT, presety własne) otwiera się na osobnym, pełnym ekranie ([WizualizacjaActivity]): WebView z grafiką WebGL wewnątrz
 * obracanej i przycinanej karty dawał na części telefonów czarny obraz, choć strona rysowała.
 *
 * Źródła dźwięku: rdzeń Szkła (odtwarzacz, Spotify Connect), a na życzenie także inne aplikacje (systemowy podgląd
 * fali – zgoda Androida). Bez dźwięku obraz przechodzi w spokojny ruch (nie jest czarny).
 */
@Composable
internal fun WizualizacjaCard(coreAvailable: Boolean) {
    val ctx = LocalContext.current
    // domyślnie tak (0.7.8): bez tego wizualizacja nie słyszy muzyki z aplikacji Spotify; Android i tak pyta o zgodę
    var inne by remember { mutableStateOf(prefs(ctx).getBoolean("inne", true)) }
    val maZgode = { ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED }
    var zgoda by remember { mutableStateOf(maZgode()) }
    val pytanie = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        zgoda = ok
        inne = ok
        prefs(ctx).edit().putBoolean("inne", ok).apply()
    }
    var komunikat by remember { mutableStateOf("") }
    GlassCard {
        Text("Wizualizacja", style = SzkloType.CardTitle)
        Text(
            if (coreAvailable) {
                "Obraz poruszany muzyką na całym ekranie. Stuknij obraz, żeby go zmienić; „Wstecz” wraca do Szkła. " +
                    "Włączona zużywa więcej baterii."
            } else {
                "Niedostępna: rdzeń Szkła nie jest wczytany."
            },
            style = SzkloType.BodySecondary,
        )
        if (coreAvailable) {
            PillButton("Otwórz wizualizację", onClick = {
                komunikat = ""
                runCatching {
                    ctx.startActivity(
                        Intent(ctx, WizualizacjaActivity::class.java).putExtra(WizualizacjaActivity.EXTRA_INNE, inne && maZgode()),
                    )
                }.onFailure {
                    Log.e(TAG_WIZ, "nie udało się otworzyć wizualizacji", it)
                    komunikat = "Nie udało się otworzyć wizualizacji: ${it.message}"
                }
            }, primary = true)
            if (komunikat.isNotEmpty()) Text(komunikat, style = SzkloType.BodySecondary)
            PillButton(
                if (inne && zgoda) "Muzyka z innych aplikacji: wł." else "Muzyka z innych aplikacji: wył.",
                onClick = {
                    when {
                        inne && zgoda -> {
                            inne = false
                            prefs(ctx).edit().putBoolean("inne", false).apply()
                        }
                        maZgode() -> {
                            zgoda = true
                            inne = true
                            prefs(ctx).edit().putBoolean("inne", true).apply()
                        }
                        else -> pytanie.launch(Manifest.permission.RECORD_AUDIO)
                    }
                },
                primary = false,
            )
            Text(
                "Muzyka z innych aplikacji (np. aplikacji Spotify): Android poprosi o zgodę na dostęp do dźwięku (raz; można też " +
                    "na ekranie wizualizacji). Android nazywa tę zgodę „mikrofon” albo „nagrywanie dźwięku”, bo nie ma osobnej zgody " +
                    "na podgląd muzyki – i blokuje go też, gdy „Dostęp do mikrofonu” jest wyłączony w szybkich ustawieniach. " +
                    "Szkło mikrofonu nie włącza: czyta tylko falę tego, co gra telefon – bez zapisu i bez wysyłania.",
                style = SzkloType.BodySecondary,
            )
        }
    }
}

/** Stan strony (JSON z `SzkloWiz.stan()`) po ludzku – na ekranie wizualizacji i w dzienniku. */
internal fun opiszStanWizualizacji(json: String?): String {
    if (json == null || json == "null" || json == "\"null\"") return "strona nie odpowiada (skrypt nie działa albo strona się nie wczytała)"
    return runCatching {
        val o = org.json.JSONObject(org.json.JSONTokener(json).nextValue() as String)
        buildList {
            add(if (o.optBoolean("viz")) "silnik: tak" else "silnik: NIE")
            if (o.optString("blad").isNotEmpty()) add("błąd: ${o.optString("blad")}")
            add("klatki ${o.optInt("klatek")}")
            add("obraz ${o.optInt("w")}×${o.optInt("h")}, widok ${o.optString("widok")}")
            add(when (val j = o.optInt("jasnosc", -1)) { -1 -> "jasność: brak pomiaru"; -2 -> "jasność: błąd odczytu"; else -> "jasność $j/255" })
            if (o.optBoolean("ukryta")) add("strona ukryta")
            // dopasowanie do utworu: środek basu i zakresy pasm, których wizualizacja nauczyła się z ostatnich sekund
            o.optJSONObject("kal")?.let { k ->
                add("bas ${k.optInt("fc")} Hz, zakres ${k.optDouble("bas")}/${k.optDouble("srodek")}/${k.optDouble("gora")} dB, uderzeń ${k.optInt("uderzen")}/10 s")
            }
            add(o.optString("preset"))
        }.joinToString(" · ")
    }.getOrElse { "nieczytelny stan: ${json.take(120)}" }
}
