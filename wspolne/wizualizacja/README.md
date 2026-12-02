# Wizualizacja muzyki

Wspólna dla programu na PC (WebView2) i aplikacji Android (WebView).

| Plik | Co |
|---|---|
| `butterchurn.min.js` | silnik: Butterchurn 2.6.7, Jordan Berg i współtwórcy, licencja MIT (`LICENSE-butterchurn.txt`) – otwarta implementacja formatu presetów MilkDrop w WebGL 2. Plik z paczki npm bez zmian poza usunięciem linii `sourceMappingURL` |
| `presety.js` | 52 presety Szkła – własne, licencja jak reszta projektu (MIT) |
| `kalibracja.js` | dopasowanie do utworu (własne): bas/środek/góra rozciągane między ruchomymi percentylami z ostatnich 10 s, ruchome okno basu, uderzenia z progiem adaptacyjnym. Test: `node tools/wizualizacja/test_kalibracja.js` |
| `wiz.js` | uruchamianie, zmiana presetów, przyjmowanie fali dźwięku od programu, wpięcie kalibracji w poziomy silnika |
| `index.html` | strona dla Androida i do prób: `index.html?test=1` (sztuczna muzyka), `&preset=N`, `&fps=N` |

Dźwięk nie przechodzi przez Web Audio: program wywołuje `SzkloWiz.fala(base64)` z 2048 bajtami (1024 próbki lewego
i 1024 prawego kanału, 8 bitów ze środkiem 128), ok. 30 razy na sekundę.

Próba wszystkich presetów naraz: `tools/wizualizacja/galeria.html` (przez lokalny serwer, np. `python -m http.server`),
z opcjami `?pion=1` (ekran telefonu) i `?cisza=1` (spokojny rytm bez muzyki). Pod miniaturą: odsetek jasnych pikseli,
na czerwono – prawie czarny obraz albo błąd shadera.

Zmierzone w tym silniku (ważne przy pisaniu presetów): dodatnie `dy` przesuwa obraz w dół; kształty i fale liczą
wysokość od dołu; położenie punktów fal własnych jest liczone względem dłuższego boku ekranu (pomocnicze `naEkran`,
`okrag` w `presety.js`); `wave_dots: 1` gasi falę wbudowaną, a tryb fali 5 przy podobnych kanałach nic nie rysuje.

MilkDrop to wizualizacja Ryana Geissa (Nullsoft). Szkło nie jest z nią powiązane i nie zawiera jej kodu ani presetów
innych autorów.
