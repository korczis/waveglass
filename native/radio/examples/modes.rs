//! Writes the modes a radio here has, with every setting of each, as the page reads them where no
//! server says them (src/modes.js): `cargo run --example modes > ../../src/modes.js`. The test
//! `the_page_has_the_modes_of_the_receiver` refuses a file that is not this.
fn main() {
    print!("{}", waveglass_radio::tuning::modes_script());
}
