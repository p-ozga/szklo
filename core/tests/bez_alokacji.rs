//! Wątek dźwięku nie może rezerwować ani zwalniać pamięci: włączanie i wyłączanie każdego modułu w trakcie grania.
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::sync::Arc;
use szklo_core::{Engine, SharedMeters, SharedParams, MODULES};

struct Licznik;
thread_local! {
    static LICZ: Cell<bool> = const { Cell::new(false) };
    static ILE: Cell<u64> = const { Cell::new(0) };
}
fn zlicz() {
    // try_with: alokator bywa wołany także przy zamykaniu wątku
    let _ = LICZ.try_with(|l| {
        if l.get() {
            let _ = ILE.try_with(|i| i.set(i.get() + 1));
        }
    });
}
unsafe impl GlobalAlloc for Licznik {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        zlicz();
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        zlicz();
        System.dealloc(p, l)
    }
    unsafe fn realloc(&self, p: *mut u8, l: Layout, n: usize) -> *mut u8 {
        zlicz();
        System.realloc(p, l, n)
    }
}
#[global_allocator]
static A: Licznik = Licznik;

fn policz(f: impl FnOnce()) -> u64 {
    ILE.with(|i| i.set(0));
    LICZ.with(|l| l.set(true));
    f();
    LICZ.with(|l| l.set(false));
    ILE.with(|i| i.get())
}

fn blok(n: &mut u64, buf: &mut [f32]) {
    for x in buf.chunks_exact_mut(2) {
        let t = *n as f32 / 48_000.0;
        // muzykopodobnie: bas, środek, góra z modulacją
        let s = 0.35 * (t * 345.0).sin() + 0.2 * (t * 6911.0).sin() * (t * 12.0).sin() + 0.08 * (t * 43_000.0).sin();
        x[0] = s;
        x[1] = s * 0.8 + 0.05 * (t * 1500.0).cos();
        *n += 1;
    }
}

#[test]
fn przelaczanie_modulow_nie_rezerwuje_pamieci() {
    for fs in [44_100.0, 48_000.0, 96_000.0] {
        let p = Arc::new(SharedParams::default());
        let mut e = Engine::new(fs, p.clone(), Arc::new(SharedMeters::default()));
        let mut buf = vec![0f32; 2 * 480];
        let mut n = 0u64;
        for m in MODULES.iter() {
            p.set_module(m.id.index(), false, 0.7);
        }
        p.set_enabled(true);
        for _ in 0..50 {
            blok(&mut n, &mut buf);
            e.process_interleaved(&mut buf, 2);
        }
        let mut zle = Vec::new();
        for m in MODULES.iter() {
            let mut razem = 0;
            for on in [true, false, true, false] {
                razem += policz(|| {
                    p.set_module(m.id.index(), on, 0.7);
                    for _ in 0..200 {
                        blok(&mut n, &mut buf);
                        e.process_interleaved(&mut buf, 2);
                    }
                });
            }
            if razem > 0 {
                zle.push(format!("{:?}: {razem}", m.id));
            }
        }
        assert!(zle.is_empty(), "{fs} Hz – rezerwacje pamięci w wątku dźwięku: {}", zle.join(", "));
    }
}

/// Skrót całego wyjścia przy przełączaniu modułów – do porównania przed i po zmianach w `reset`:
/// `cargo test --release -p szklo-core --test bez_alokacji -- --ignored --nocapture`
#[test]
#[ignore]
fn skrot_wyjscia() {
    for fs in [44_100.0, 48_000.0, 96_000.0] {
        let p = Arc::new(SharedParams::default());
        let mut e = Engine::new(fs, p.clone(), Arc::new(SharedMeters::default()));
        let mut buf = vec![0f32; 2 * 480];
        let mut n = 0u64;
        for m in MODULES.iter() {
            p.set_module(m.id.index(), false, 0.7);
        }
        for m in MODULES.iter() {
            let mut h = 0xcbf2_9ce4_8422_2325u64;
            for on in [true, false, true, false] {
                p.set_module(m.id.index(), on, 0.7);
                for _ in 0..200 {
                    blok(&mut n, &mut buf);
                    e.process_interleaved(&mut buf, 2);
                    for v in &buf {
                        h = (h ^ v.to_bits() as u64).wrapping_mul(0x100_0000_01b3);
                    }
                }
            }
            println!("{fs} {:?} {h:016x}", m.id);
        }
    }
}
