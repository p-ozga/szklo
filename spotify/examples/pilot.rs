//! Próba pilota na żywo (Windows, zapisane logowanie Szkła).
//! `cargo run -p szklo-spotify --example pilot` – tylko lista urządzeń Spotify Connect (nic nie gra).
//! `cargo run -p szklo-spotify --example pilot -- graj <kontekst> <utwor>` – polecenie „graj” dla aplikacji na tym PC.
use librespot_core::{cache::Cache, session::Session, SessionConfig};
use std::time::Duration;
use szklo_spotify::pilot::Pilot;

#[tokio::main]
async fn main() {
    let d = std::path::PathBuf::from(std::env::var("APPDATA").unwrap()).join("Szklo").join("spotify");
    let cr = Cache::new(Some(d), None, None, None).unwrap().credentials().expect("brak logowania w Szkle");
    let s = Session::new(SessionConfig { client_id: "65b708073fc0480ea92a077233ca87bd".into(), ..Default::default() }, None);
    s.connect(cr, false).await.expect("połączenie");
    let p = match Pilot::uruchom(s).await {
        Ok(p) => p,
        Err(e) => return println!("pilot: BŁĄD {e}"),
    };
    println!("klaster: {:?}", p.opis_klastra().await);
    let komputer = std::env::var("COMPUTERNAME").unwrap_or_default();
    match p.urzadzenia().await {
        Ok(u) => {
            println!("urządzenia ({}):", u.len());
            for d in &u {
                println!("  {} | {} | aktywne: {} | to ten komputer: {}", d.nazwa, d.typ, d.aktywne, d.nazwa.eq_ignore_ascii_case(&komputer));
            }
            println!("wybrane: {:?}", szklo_spotify::pilot::wybierz(&u, &komputer).map(|d| d.nazwa));
        }
        Err(e) => println!("urządzenia: BŁĄD {e}"),
    }
    let a: Vec<String> = std::env::args().collect();
    if a.len() == 4 && a[1] == "graj" {
        match p.graj(&a[2], &a[3], &komputer, Duration::from_secs(5)).await {
            Ok(d) => println!("graj: wysłano do {}", d.nazwa),
            Err(e) => println!("graj: BŁĄD {e}"),
        }
    }
}
