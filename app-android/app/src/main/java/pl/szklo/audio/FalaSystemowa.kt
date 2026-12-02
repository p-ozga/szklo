package pl.szklo.audio

import android.content.Context
import android.media.AudioManager
import android.media.audiofx.Visualizer
import android.util.Log
import kotlin.math.abs
import kotlin.math.pow

/**
 * Fala dźwięku z innych aplikacji (np. aplikacji Spotify) dla wizualizacji – systemowy podgląd fali Androida
 * ([Visualizer]).
 *
 * Kolejność prób: najpierw sesje audio zgłoszone przez odtwarzacze (te same, do których Szkło podpina efekty –
 * najnowsza pierwsza), na końcu wyjście całego telefonu (sesja 0). Sesja 0 na wielu telefonach otwiera się bez błędu,
 * ale daje samą ciszę – dlatego gdy Android zgłasza, że gra muzyka, a podgląd przez ~1,5 s słyszy ciszę, przechodzimy
 * do następnej sesji. Gdy odtwarzacz zgłosi nową sesję (np. kolejna aplikacja), zaczynamy od niej.
 *
 * Wymaga zgody RECORD_AUDIO (taka jest zasada Androida dla podglądu fali), ale mikrofonu nie używa: daje tylko 1024
 * próbki tego, co gra telefon, bez zapisu i bez wysyłania. Wynik w formacie rdzenia: 1024 bajty lewy + 1024 prawy (mono).
 *
 * Głośność: Android oddaje każdą falę rozciągniętą na pełne 8 bitów (cichy i głośny fragment wyglądają tak samo).
 * Żeby obraz odróżniał ciche od głośnego, pytamy też o zmierzony szczyt dźwięku (pomiar systemowy, okno ok. 0,3 s)
 * i skalujemy falę względem najgłośniejszego miejsca z ostatnich sekund. Gdy telefon pomiaru nie daje – fala jak dotąd.
 */
class FalaSystemowa(ctx: Context) {
    private val audio = ctx.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var v: Visualizer? = null
    private var bufor = ByteArray(0)
    private var kandydaci: List<Int> = emptyList()
    private var indeks = 0
    private var znaneSesje: Set<Int> = emptySet()
    private var cisza = 0
    private var odczyty = 0
    /** Ile razy przeszliśmy całą listę bez dźwięku – potem próbujemy rzadziej i nie zaśmiecamy dziennika. */
    private var kola = 0

    /** Pomiar szczytu dźwięku działa na bieżącej sesji. */
    private var pomiar = false
    private val miara = Visualizer.MeasurementPeakRms()

    /** Najgłośniejszy szczyt z ostatnich sekund (liniowo; wolno opada – połowa po ok. 5 s). */
    private var obwiednia = 0f

    /** Bieżąca sesja (-1 = żadna). */
    var sesja = -1
        private set

    /**
     * Telefon gra muzykę, a żadna sesja nie daje dźwięku (przeszliśmy całą listę). Najczęstsza przyczyna: Android blokuje
     * podgląd – np. wyłączony „Dostęp do mikrofonu” w szybkich ustawieniach (obejmuje też podgląd fali), albo odtwarzacz
     * gra w sposób, którego podgląd nie widzi.
     */
    val gluchy: Boolean
        get() = kola > 0

    /** Ostatni błąd otwarcia (do komunikatu). */
    var blad: String? = null
        private set

    /** Krótki opis źródła do dziennika i na ekran, np. „sesja 22337 (com.spotify.music)”. */
    val opis: String
        get() = when (sesja) {
            -1 -> "brak"
            0 -> "wyjście telefonu (sesja 0)"
            else -> "sesja $sesja${AudioHub.global.value.sessions[sesja]?.let { " ($it)" } ?: ""}"
        }

    private fun listaKandydatow(): List<Int> {
        val g = AudioHub.global.value
        // najnowsze zgłoszenia na końcu mapy → odwrotnie; podpięte efektem (pewnie grają) najpierw
        val sesje = g.sessions.keys.reversed()
        return (sesje.filter { it in g.attached } + sesje + 0).distinct()
    }

    /** Otwiera podgląd od pierwszej sesji, która się otworzy; true = działa. */
    fun otworz(): Boolean {
        kandydaci = listaKandydatow()
        znaneSesje = AudioHub.global.value.sessions.keys
        Log.i(TAG, "podgląd fali: kandydaci ${kandydaci.joinToString()}")
        return otworzOd(0)
    }

    private fun otworzOd(start: Int): Boolean {
        zamknij()
        for (i in start until kandydaci.size) {
            val s = kandydaci[i]
            val x = runCatching { Visualizer(s) }.getOrElse {
                Log.w(TAG, "podgląd fali sesji $s niedostępny: ${it.message}")
                blad = it.message ?: it.javaClass.simpleName
                null
            } ?: continue
            val ok = runCatching {
                x.captureSize = Visualizer.getCaptureSizeRange()[1].coerceAtMost(1024)
                x.scalingMode = Visualizer.SCALING_MODE_NORMALIZED
                // pomiar szczytu jest dodatkiem: gdy telefon go nie obsługuje, podgląd działa bez niego
                pomiar = runCatching { x.setMeasurementMode(Visualizer.MEASUREMENT_MODE_PEAK_RMS) == Visualizer.SUCCESS }.getOrDefault(false)
                x.enabled = true
            }.onFailure { Log.w(TAG, "podgląd fali sesji $s: ${it.message}") }.isSuccess
            if (ok) {
                v = x
                sesja = s
                indeks = i
                bufor = ByteArray(x.captureSize)
                blad = null
                cisza = 0
                obwiednia = 0f
                Log.i(TAG, "podgląd fali: $opis, ${x.captureSize} próbek, pomiar głośności: ${if (pomiar) "tak" else "nie"}")
                return true
            }
            runCatching { x.release() }
        }
        return false
    }

    /** Fala do [out] (min. 2048 bajtów); false – nic nie gra albo podgląd nie działa. Wołać ok. 30 razy na sekundę. */
    fun czytaj(out: ByteArray): Boolean {
        // co ~3 s: nowa sesja zgłoszona przez odtwarzacz → zaczynamy od niej
        if (++odczyty % 90 == 0) {
            val teraz = AudioHub.global.value.sessions.keys
            if (teraz != znaneSesje && (teraz - znaneSesje).isNotEmpty()) {
                Log.i(TAG, "podgląd fali: nowa sesja odtwarzacza ${teraz - znaneSesje}")
                otworz()
            }
            znaneSesje = teraz
        }
        val x: Visualizer = v ?: return false
        val kod: Int = try {
            x.getWaveForm(bufor)
        } catch (e: IllegalStateException) {
            Visualizer.ERROR
        }
        val n = bufor.size
        var maks = 0
        if (kod == Visualizer.SUCCESS && n > 0) {
            for (b in bufor) maks = maxOf(maks, abs((b.toInt() and 0xFF) - 128))
        }
        if (maks < 2) {
            // cisza: jeśli Android mówi, że gra muzyka, ta sesja nie daje dźwięku → następna
            if (audio.isMusicActive && ++cisza >= (if (kola == 0) 45 else 300)) {
                val nast = indeks + 1
                if (kola < 2) Log.i(TAG, "podgląd fali: $opis – cisza, choć gra muzyka (kod $kod); próbuję następnej")
                if (nast >= kandydaci.size || !otworzOd(nast)) {
                    // koniec listy – od początku (sesje mogły się zmienić); bez zapętlenia w jednym odczycie
                    if (kola++ == 0) Log.w(TAG, "podgląd fali: żadna sesja nie daje dźwięku – Android albo odtwarzacz nie udostępnia fali")
                    kandydaci = listaKandydatow()
                    otworzOd(0)
                }
            }
            return false
        }
        cisza = 0
        if (kola > 0) Log.i(TAG, "podgląd fali: dźwięk z $opis")
        kola = 0
        // fala rozciągnięta dokładnie do szczytu, a potem ściszona o tyle, o ile ten fragment jest cichszy od
        // najgłośniejszego z ostatnich sekund (nie mniej niż do 6% – żeby cichy fragment nadal było widać)
        var k = 1f
        if (pomiar) {
            val kodP = try {
                x.getMeasurementPeakRms(miara)
            } catch (e: IllegalStateException) {
                Visualizer.ERROR
            }
            if (kodP == Visualizer.SUCCESS && miara.mPeak > -9600 && miara.mPeak <= 0) {
                val lin = 10.0.pow(miara.mPeak / 2000.0).toFloat()
                obwiednia = maxOf(lin, obwiednia * 0.995f)
                k = (lin / obwiednia).coerceIn(0.06f, 1f)
            }
        }
        val skala = k * 100f / maks
        for (i in 0 until 1024) {
            val v = ((bufor[i * n / 1024].toInt() and 0xFF) - 128) * skala
            val b = (128 + v.toInt().coerceIn(-127, 127)).toByte()
            out[i] = b
            out[1024 + i] = b
        }
        return true
    }

    fun zamknij() {
        runCatching { v?.enabled = false }
        runCatching { v?.release() }
        v = null
        sesja = -1
    }

    private companion object {
        const val TAG = "SzkloFala"
    }
}
