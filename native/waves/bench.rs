//! What a wave costs, one line a figure: a slider redraws with every step, so the slowest must keep up.
//! `--check` refuses a figure past its bound (exit 1).
use std::time::Instant;
use waveglass_waves::{abi::wg_wave, draw, Kind, Wave};

fn main() {
    let mut wrong = 0;
    let mut figure = |name: &str, bound: f64, run: &dyn Fn()| {
        let ms = (0..10).map(|_| {
            let t = Instant::now();
            run();
            t.elapsed().as_secs_f64() * 1e3
        }).fold(f64::INFINITY, f64::min);
        println!("{name}: {ms:.3} ms{}", if ms <= bound { "" } else { "  <- past its bound" });
        wrong += usize::from(ms > bound);
    };
    let wave = |kind, states| Wave { kind, states, index: 0.5, bt: 0.3, roll: 0.35, snr: 30.0 };
    figure("native/waves/lib.rs: a shaped 16-QAM", 30.0, &|| { std::hint::black_box(draw(&wave(Kind::Quadrature, 16))); });
    figure("native/waves/lib.rs: the longest chirp of LoRa", 60.0, &|| { std::hint::black_box(draw(&wave(Kind::Chirp, 4096))); });
    figure("native/waves/lib.rs: 512 carriers, precoded", 60.0, &|| { std::hint::black_box(draw(&wave(Kind::Precoded, 512))); });
    figure("native/waves/lib.rs: AFSK in FM", 30.0, &|| { std::hint::black_box(draw(&wave(Kind::Afsk, 2))); });
    figure("native/waves/lib.rs: independent sidebands", 30.0, &|| { std::hint::black_box(draw(&wave(Kind::Isb, 2))); });
    figure("native/waves/spectrum.rs: 1536 carriers and their spectrum", 60.0, &|| { std::hint::black_box(draw(&wave(Kind::Carriers, 1536))); });
    figure("native/waves/abi.rs: GMSK as the page asks for it", 30.0, &|| { std::hint::black_box(wg_wave(5, 2, 0.5, 0.3, 0.0, 30.0)); });
    if wrong > 0 && std::env::args().any(|a| a == "--check") {
        std::process::exit(1);
    }
}
