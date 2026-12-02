//! Pilot Spotify Connect: Szkło zgłasza się jako **ukryte urządzenie-obserwator** (nie gra dźwięku, nie widać go na
//! liście urządzeń) i wysyła aplikacji Spotify na tym komputerze polecenie „graj ten kontekst od tego utworu”.
//! Tak samo sterują sobą nawzajem oficjalne aplikacje Spotify (np. telefon → komputer). Dźwięk gra aplikacja Spotify.
//!
//! Dlaczego nie link `spotify:track:…`: aplikacja na komputerze, gdy już coś gra, tylko otwiera stronę utworu
//! i gra dalej poprzedni (sprawdzone w dzienniku 0.7.6).
//!
//! Wymaga zalogowanej sesji librespot z Premium; dealer (gniazdo poleceń Spotify) uruchamiany tu, bo na PC nie działa
//! odbiornik Spirc. Na Androidzie dealer uruchamia Spirc – tam pilot nie jest używany.

use futures_util::StreamExt;
use librespot_core::dealer::protocol::Message;
use librespot_core::{Error, Session};
use librespot_protocol::connect::{Capabilities, Cluster, Device, DeviceInfo, MemberType, PutStateReason, PutStateRequest};
use librespot_protocol::devices::DeviceType;
use librespot_protocol::player::PlayerState;
use protobuf::{EnumOrUnknown, Message as _, MessageField};
use serde_json::json;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::dane::POLUBIONE;

/// Urządzenie Spotify Connect (do wyboru celu i do dziennika).
#[derive(Clone, Debug, PartialEq)]
pub struct Urzadzenie {
    pub id: String,
    pub nazwa: String,
    /// `COMPUTER`, `SMARTPHONE`…
    pub typ: String,
    pub aktywne: bool,
}

pub struct Pilot {
    session: Session,
}

impl Pilot {
    /// Uruchamia dealer, czeka na identyfikator połączenia i rejestruje ukryte urządzenie. Wołać raz na sesję,
    /// zanim ktokolwiek inny uruchomi dealer tej sesji.
    pub async fn uruchom(session: Session) -> Result<Pilot, String> {
        let mut polaczenia = session
            .dealer()
            .listen_for("hm://pusher/v1/connections/", |m: Message| {
                m.headers.get("Spotify-Connection-Id").cloned().ok_or_else(|| Error::not_found("Spotify-Connection-Id"))
            })
            .map_err(|e| format!("dealer: {e}"))?;
        session.dealer().start().await.map_err(|e| format!("dealer: {e}"))?;
        let id = tokio::time::timeout(Duration::from_secs(15), polaczenia.next())
            .await
            .map_err(|_| "dealer: brak identyfikatora połączenia (15 s)".to_string())?
            .ok_or("dealer: połączenie zamknięte")?
            .map_err(|e| format!("dealer: {e}"))?;
        session.set_connection_id(&id);
        // dealer po zerwaniu łączy się sam i dostaje nowy identyfikator
        let s = session.clone();
        tokio::spawn(async move {
            while let Some(r) = polaczenia.next().await {
                if let Ok(id) = r {
                    s.set_connection_id(&id);
                }
            }
        });
        let p = Pilot { session };
        p.klaster().await?;
        log::info!("Spotify: pilot gotowy (ukryte urządzenie {})", p.session.device_id());
        Ok(p)
    }

    pub fn sesja_wazna(&self) -> bool {
        !self.session.is_invalid()
    }

    /// Zgłasza ukryte urządzenie i zwraca bieżący stan („klaster”) urządzeń konta.
    async fn klaster(&self) -> Result<Cluster, String> {
        let s = &self.session;
        let req = PutStateRequest {
            member_type: EnumOrUnknown::new(MemberType::CONNECT_STATE),
            put_state_reason: EnumOrUnknown::new(PutStateReason::NEW_DEVICE),
            device: MessageField::some(Device {
                device_info: MessageField::some(DeviceInfo {
                    can_play: false,
                    name: "Szkło (pilot)".into(),
                    device_id: s.device_id().to_string(),
                    device_type: EnumOrUnknown::new(DeviceType::OBSERVER),
                    device_software_version: env!("CARGO_PKG_VERSION").into(),
                    client_id: s.client_id(),
                    capabilities: MessageField::some(Capabilities {
                        hidden: true,
                        is_observable: true,
                        gaia_eq_connect_id: true,
                        ..Default::default()
                    }),
                    ..Default::default()
                }),
                player_state: MessageField::some(PlayerState { session_id: s.session_id(), ..Default::default() }),
                ..Default::default()
            }),
            ..Default::default()
        };
        let b = s.spclient().put_connect_state_request(&req).await.map_err(|e| format!("stan urządzeń: {e}"))?;
        Cluster::parse_from_bytes(&b).map_err(|e| format!("stan urządzeń: {e}"))
    }

    /// Do dziennika: aktywne urządzenie i wszystkie wpisy klastra (nazwa, typ, ukryte, czy może grać).
    pub async fn opis_klastra(&self) -> Result<String, String> {
        let k = self.klaster().await?;
        let w: Vec<String> = k
            .device
            .values()
            .map(|d| {
                format!(
                    "{} [{:?}, ukryte: {}, gra: {}, {}]",
                    d.name,
                    d.device_type.enum_value(),
                    d.capabilities.as_ref().is_some_and(|c| c.hidden),
                    d.can_play,
                    if d.device_id == self.session.device_id() { "pilot" } else { "inne" }
                )
            })
            .collect();
        let ps = &k.player_state;
        Ok(format!(
            "aktywne: „{}”, urządzeń: {} → {}; odtwarzanie: gra {} pauza {} utwór {} kontekst {} sesja {} pochodzenie {:?}",
            k.active_device_id,
            k.device.len(),
            w.join("; "),
            ps.is_playing,
            ps.is_paused,
            ps.track.uri,
            ps.context_uri,
            ps.session_id,
            ps.play_origin.device_identifier
        ))
    }

    /// Widoczne urządzenia konta (bez pilota).
    pub async fn urzadzenia(&self) -> Result<Vec<Urzadzenie>, String> {
        let k = self.klaster().await?;
        Ok(lista(&k, self.session.device_id()))
    }

    /// Gra `utwor` w kontekście `kontekst` na urządzeniu `komputer` (nazwa urządzenia aplikacji Spotify na tym PC,
    /// zwykle nazwa komputera). Gdy aplikacja dopiero startuje, czeka na nią do `czekaj`. Zwraca urządzenie docelowe.
    pub async fn graj(&self, kontekst: &str, utwor: &str, komputer: &str, czekaj: Duration) -> Result<Urzadzenie, String> {
        let koniec = tokio::time::Instant::now() + czekaj;
        let cel = loop {
            let u = self.urzadzenia().await?;
            if let Some(c) = wybierz(&u, komputer) {
                break c;
            }
            if tokio::time::Instant::now() >= koniec {
                let opis: Vec<String> = u.iter().map(|d| format!("{} ({})", d.nazwa, d.typ)).collect();
                return Err(format!("aplikacji Spotify na tym komputerze nie ma na liście urządzeń: [{}]", opis.join(", ")));
            }
            tokio::time::sleep(Duration::from_millis(1500)).await;
        };
        let polecenie = polecenie_graj(kontekst, utwor, self.session.username().as_str());
        log::info!("Spotify: pilot → „{}” ({}): graj {utwor} w {}", cel.nazwa, cel.typ, polecenie["command"]["context"]["uri"]);
        self.session
            .spclient()
            .player_command(self.session.device_id(), &cel.id, &polecenie)
            .await
            .map_err(|e| format!("polecenie dla „{}”: {e}", cel.nazwa))?;
        Ok(cel)
    }
}

fn lista(k: &Cluster, moj: &str) -> Vec<Urzadzenie> {
    let mut v: Vec<Urzadzenie> = k
        .device
        .values()
        .filter(|d| d.device_id != moj && !d.capabilities.as_ref().is_some_and(|c| c.hidden))
        .map(|d| Urzadzenie {
            id: d.device_id.clone(),
            nazwa: d.name.clone(),
            typ: d.device_type.enum_value().map(|t| format!("{t:?}")).unwrap_or_else(|v| v.to_string()),
            aktywne: d.device_id == k.active_device_id,
        })
        .collect();
    v.sort_by(|a, b| a.nazwa.cmp(&b.nazwa));
    v
}

/// Cel: aplikacja Spotify na tym komputerze – komputer o nazwie tego PC; gdy nazwa się nie zgadza, aktywny komputer;
/// potem jedyny komputer na liście. Telefonów i głośników nie wybieramy (muzyka ma grać tutaj, przez Szkło).
pub fn wybierz(u: &[Urzadzenie], komputer: &str) -> Option<Urzadzenie> {
    let komp: Vec<&Urzadzenie> = u.iter().filter(|d| d.typ == "COMPUTER").collect();
    let k = komputer.trim();
    komp.iter()
        .find(|d| !k.is_empty() && d.nazwa.trim().eq_ignore_ascii_case(k))
        .or_else(|| komp.iter().find(|d| d.aktywne))
        .or_else(|| if komp.len() == 1 { komp.first() } else { None })
        .map(|d| (*d).clone())
}

/// Kontekst Spotify dla polecenia: listy Szkła mają własne adresy (`spotify:collection` = Polubione utwory).
pub fn kontekst_spotify(kontekst: &str, uzytkownik: &str) -> String {
    if kontekst == POLUBIONE {
        format!("spotify:user:{uzytkownik}:collection")
    } else {
        kontekst.to_string()
    }
}

/// Czy dla tego adresu listy da się wysłać polecenie z kontekstem (inaczej – album utworu). Strona wykonawcy nie:
/// jej kontekst w Spotify to tylko najpopularniejsze utwory, a lista w Szkle ma też dyskografię.
pub fn kontekst_grywalny(k: &str) -> bool {
    k == POLUBIONE || ["spotify:playlist:", "spotify:album:", "spotify:show:"].iter().any(|p| k.starts_with(p))
}

/// Kontekst dla kliknięcia: otwarta lista, gdy Spotify ją zna; inaczej album utworu; w ostateczności sam utwór.
pub fn kontekst_dla(lista: &str, album: &str, utwor: &str) -> String {
    if kontekst_grywalny(lista) {
        lista.to_string()
    } else if album.starts_with("spotify:album:") {
        album.to_string()
    } else {
        utwor.to_string()
    }
}

fn polecenie_graj(kontekst: &str, utwor: &str, uzytkownik: &str) -> serde_json::Value {
    let ctx = kontekst_spotify(kontekst, uzytkownik);
    let teraz = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
    json!({
        "command": {
            "context": { "uri": ctx, "url": format!("context://{ctx}"), "metadata": {} },
            "play_origin": { "feature_identifier": "szklo", "feature_version": env!("CARGO_PKG_VERSION") },
            "options": { "license": "on-demand", "skip_to": { "track_uri": utwor }, "player_options_override": {} },
            "logging_params": { "command_id": format!("{:032x}", teraz as u128 ^ 0x5a6b_6c6f_0000_0000_0000_0000_0000_0000u128), "command_initiated_time": teraz },
            "endpoint": "play"
        }
    })
}

#[cfg(test)]
mod testy {
    use super::*;

    fn u(n: &str, t: &str, a: bool) -> Urzadzenie {
        Urzadzenie { id: n.into(), nazwa: n.into(), typ: t.into(), aktywne: a }
    }

    #[test]
    fn wybor_urzadzenia() {
        let l = vec![u("Telefon", "SMARTPHONE", true), u("DESKTOP-ABC", "COMPUTER", false), u("Laptop", "COMPUTER", false)];
        assert_eq!(wybierz(&l, "desktop-abc").unwrap().nazwa, "DESKTOP-ABC");
        // nazwa nie pasuje, dwa komputery, żaden aktywny → nie zgadujemy
        assert!(wybierz(&l, "INNY").is_none());
        let l2 = vec![u("Telefon", "SMARTPHONE", true), u("PC", "COMPUTER", false)];
        assert_eq!(wybierz(&l2, "INNY").unwrap().nazwa, "PC");
        assert!(wybierz(&[u("Telefon", "SMARTPHONE", true)], "PC").is_none());
    }

    #[test]
    fn konteksty() {
        assert_eq!(kontekst_spotify(POLUBIONE, "jan"), "spotify:user:jan:collection");
        assert_eq!(kontekst_spotify("spotify:playlist:x", "jan"), "spotify:playlist:x");
        assert!(kontekst_grywalny("spotify:album:x") && kontekst_grywalny(POLUBIONE));
        assert!(!kontekst_grywalny("szklo:albumy") && !kontekst_grywalny("szukaj:abc") && !kontekst_grywalny("spotify:artist:a"));
        assert_eq!(kontekst_dla("spotify:playlist:p", "spotify:album:a", "spotify:track:t"), "spotify:playlist:p");
        assert_eq!(kontekst_dla("szukaj:x", "spotify:album:a", "spotify:track:t"), "spotify:album:a");
        assert_eq!(kontekst_dla("spotify:artist:w", "", "spotify:track:t"), "spotify:track:t");
        let p = polecenie_graj("spotify:playlist:x", "spotify:track:y", "jan");
        assert_eq!(p["command"]["endpoint"], "play");
        assert_eq!(p["command"]["options"]["skip_to"]["track_uri"], "spotify:track:y");
        assert_eq!(p["command"]["context"]["url"], "context://spotify:playlist:x");
    }
}
