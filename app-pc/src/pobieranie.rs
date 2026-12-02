//! Pobieranie cudzych instalatorów: tylko HTTPS, z porównaniem sumy SHA-256 ogłoszonej przez serwis wydania.
//! Plik, którego suma się nie zgadza, jest usuwany i nigdy nie jest uruchamiany.
//!
//! Czego to NIE daje: instalatory Equalizer APO i MilkDrop 3 nie są podpisane przez autorów, więc suma chroni przed
//! uszkodzeniem i podmianą po drodze (np. na serwerze lustrzanym), a nie przed przejęciem konta autora w serwisie.

use sha2::Digest;
use std::io::{Read, Write};
use std::path::Path;
use std::time::Duration;

pub struct Zadanie<'a> {
    pub url: &'a str,
    pub cel: &'a Path,
    /// oczekiwana suma SHA-256 (64 znaki szesnastkowe)
    pub sha256: &'a str,
    /// 0 = nieznany
    pub rozmiar: u64,
    /// nazwa do komunikatów postępu
    pub nazwa: &'a str,
}

pub fn klient(limit: Duration) -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .https_only(true)
        .user_agent("Szklo-DSP")
        .connect_timeout(Duration::from_secs(20))
        // zerwane połączenie nie wisi w nieskończoność
        .timeout(Some(limit))
        .build()
        .map_err(|e| e.to_string())
}

/// Suma SHA-256 w jednolitym zapisie: 64 małe cyfry szesnastkowe, z przedrostkiem „sha256:” albo bez. None = to nie suma.
pub fn suma(s: &str) -> Option<String> {
    let s = s.trim();
    let s = s.strip_prefix("sha256:").unwrap_or(s).to_ascii_lowercase();
    (s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())).then_some(s)
}

/// Pobiera do `cel`; przy niezgodnej sumie, rozmiarze albo rodzaju pliku usuwa pobrane dane i zwraca błąd.
pub fn pobierz(k: &reqwest::blocking::Client, z: &Zadanie, postep: &dyn Fn(String)) -> Result<u64, String> {
    let oczekiwana = suma(z.sha256).ok_or("brak sumy kontrolnej – nie pobieram")?;
    log::info!("{}: pobieram {}", z.nazwa, z.url);
    let mut odp = k.get(z.url).send().and_then(|r| r.error_for_status()).map_err(|e| format!("pobieranie: {e}"))?;
    let calosc = if z.rozmiar > 0 { z.rozmiar } else { odp.content_length().unwrap_or(0) };
    zapisz(&mut odp, z, &oczekiwana, calosc, postep)
}

fn zapisz(zrodlo: &mut dyn Read, z: &Zadanie, oczekiwana: &str, calosc: u64, postep: &dyn Fn(String)) -> Result<u64, String> {
    if let Some(d) = z.cel.parent() {
        std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    let tymcz = z.cel.with_extension("czesc");
    // każde wyjście z błędem usuwa niedokończony plik
    struct Sprzataj<'a>(&'a Path, bool);
    impl Drop for Sprzataj<'_> {
        fn drop(&mut self) {
            if self.1 {
                let _ = std::fs::remove_file(self.0);
            }
        }
    }
    let mut sprzataj = Sprzataj(&tymcz, true);
    let mut f = std::fs::File::create(&tymcz).map_err(|e| e.to_string())?;
    let mut skrot = sha2::Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    let mut naglowek: Vec<u8> = Vec::new();
    let (mut ile, mut ost) = (0u64, 0u64);
    loop {
        let n = zrodlo.read(&mut buf).map_err(|e| format!("pobieranie przerwane: {e}"))?;
        if n == 0 {
            break;
        }
        if naglowek.len() < 2 {
            naglowek.extend_from_slice(&buf[..n.min(2)]);
        }
        f.write_all(&buf[..n]).map_err(|e| e.to_string())?;
        skrot.update(&buf[..n]);
        ile += n as u64;
        if ile - ost > 500_000 {
            ost = ile;
            let proc = if calosc > 0 { format!(" ({} %)", (ile * 100 / calosc).min(100)) } else { String::new() };
            postep(format!("Pobieram {}: {:.1} MB{proc}", z.nazwa, ile as f64 / 1e6));
        }
    }
    drop(f);
    if calosc > 0 && ile != calosc {
        return Err(format!("pobrano {ile} z {calosc} B – spróbuj ponownie"));
    }
    // serwis potrafi zwrócić stronę HTML zamiast programu Windows
    if !naglowek.starts_with(b"MZ") {
        return Err(format!("pobrany plik nie jest instalatorem {} – spróbuj ponownie później", z.nazwa));
    }
    let jest: String = skrot.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if jest != oczekiwana {
        log::error!("{}: suma SHA-256 {jest}, oczekiwana {oczekiwana} – plik usunięty", z.nazwa);
        return Err(format!("suma kontrolna pobranego pliku {} się nie zgadza – plik usunięty i nie został uruchomiony", z.nazwa));
    }
    let _ = std::fs::remove_file(z.cel);
    std::fs::rename(&tymcz, z.cel).map_err(|e| e.to_string())?;
    sprzataj.1 = false;
    log::info!("{}: pobrano {ile} B, suma SHA-256 zgodna", z.nazwa);
    Ok(ile)
}

/// Czy plik ma ważny podpis Authenticode firmy Microsoft (sprawdza Windows).
#[cfg(windows)]
pub fn podpis_microsoft(plik: &Path) -> bool {
    use std::os::windows::process::CommandExt;
    let ps = format!(r"{}\System32\WindowsPowerShell\v1.0\powershell.exe", std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into()));
    // ścieżka idzie zmienną środowiskową, nie w treści polecenia
    let skrypt = "$s = Get-AuthenticodeSignature -LiteralPath $env:SZKLO_PLIK; if ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject -match '(^|, )O=Microsoft Corporation(,|$)') { 'TAK' } else { 'NIE ' + $s.Status }";
    let w = std::process::Command::new(ps)
        .args(["-NoProfile", "-NonInteractive", "-Command", skrypt])
        .env("SZKLO_PLIK", plik)
        // PowerShell 7 w zmiennej PSModulePath psuje moduły Windows PowerShell
        .env_remove("PSModulePath")
        .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
        .output();
    match w {
        Ok(o) => {
            let t = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if t != "TAK" {
                log::error!("podpis {}: {t}", plik.display());
            }
            t == "TAK"
        }
        Err(e) => {
            log::error!("sprawdzanie podpisu: {e}");
            false
        }
    }
}
#[cfg(not(windows))]
pub fn podpis_microsoft(_: &Path) -> bool {
    false
}

#[cfg(test)]
mod testy {
    use super::*;

    fn sha(b: &[u8]) -> String {
        sha2::Sha256::digest(b).iter().map(|b| format!("{b:02x}")).collect()
    }
    fn proba(nazwa: &str, dane: &[u8], oczekiwana: &str, rozmiar: u64) -> (Result<u64, String>, bool, bool) {
        let d = std::env::temp_dir().join(format!("szklo-pobieranie-{}-{nazwa}", std::process::id()));
        let _ = std::fs::create_dir_all(&d);
        let cel = d.join("plik.exe");
        let z = Zadanie { url: "", cel: &cel, sha256: oczekiwana, rozmiar, nazwa: "Próba" };
        let w = zapisz(&mut &dane[..], &z, oczekiwana, rozmiar, &|_| {});
        let wynik = (w, cel.exists(), cel.with_extension("czesc").exists());
        let _ = std::fs::remove_dir_all(&d);
        wynik
    }

    #[test]
    fn zgodna_suma_zostawia_plik() {
        let dane = b"MZ program";
        assert_eq!(proba("ok", dane, &sha(dane), dane.len() as u64), (Ok(dane.len() as u64), true, false));
    }
    #[test]
    fn niezgodny_plik_znika() {
        let dane = b"MZ podmieniony";
        for (n, d, s, r) in [("suma", &dane[..], sha(b"MZ oryginal"), 0), ("html", b"<html>", sha(b"<html>"), 0), ("krotki", &dane[..], sha(dane), 999), ("pusty", b"", sha(b""), 0)] {
            let (w, cel, czesc) = proba(n, d, &s, r);
            assert!(w.is_err() && !cel && !czesc, "{n}: {w:?} {cel} {czesc}");
        }
    }
    #[test]
    fn zapis_sumy() {
        let s = "AB".repeat(32);
        assert_eq!(suma(&format!(" sha256:{s} ")), Some("ab".repeat(32)));
        assert_eq!(suma(&s), Some("ab".repeat(32)));
        for zla in ["", "sha256:", "md5:abc", &"g".repeat(64), &"a".repeat(63)] {
            assert_eq!(suma(zla), None, "{zla}");
        }
    }
    #[cfg(windows)]
    #[test]
    fn podpis_rozroznia_pliki() {
        let win = std::env::var("SystemRoot").unwrap();
        // powershell.exe jest podpisany przez Microsoft (katalogiem Windows); własny plik testu – nie
        assert!(podpis_microsoft(&Path::new(&win).join(r"System32\WindowsPowerShell\v1.0\powershell.exe")));
        assert!(!podpis_microsoft(&std::env::current_exe().unwrap()));
    }
}
