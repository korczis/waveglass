//! One ABI for every wasm module a page asks in JSON: `exports!(wg_call => call)` gives the module
//! `wg_alloc`, `wg_free` and an entry per function `fn(&str) -> Value`.
//!
//! The caller takes room with `wg_alloc`, writes UTF-8 into it, calls the entry with its place and
//! length, reads the answer (its length as u32, little endian, then the JSON) and gives both back
//! with `wg_free`. The names are exported from wasm only: a program that holds two such modules would have each twice.
#![deny(missing_docs)]

pub use serde_json::Value;

/// Room for `len` bytes, for the caller to write into.
pub fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}
/// Gives back what `alloc` or `answered` returned.
///
/// # Safety
/// `ptr` and `len` are those of one earlier `alloc`, or of an answer with its 4-byte head.
pub unsafe fn free(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}
/// The answer of `by` to the text at `ptr`.
///
/// # Safety
/// `ptr` points to `len` bytes that `alloc` returned and the caller wrote.
pub unsafe fn answered(ptr: *const u8, len: usize, by: fn(&str) -> Value) -> *mut u8 {
    let text = String::from_utf8_lossy(std::slice::from_raw_parts(ptr, len));
    let answer = by(&text).to_string().into_bytes();
    let mut out = (answer.len() as u32).to_le_bytes().to_vec();
    out.extend(answer);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

/// Gives the module its `wg_alloc` and `wg_free`, and an entry for each `name => function`.
#[macro_export]
macro_rules! exports {
    ($($name:ident => $by:path),+) => {
        /// See `json_abi::alloc`.
        #[cfg_attr(target_arch = "wasm32", no_mangle)]
        pub extern "C" fn wg_alloc(len: usize) -> *mut u8 {
            $crate::alloc(len)
        }
        /// # Safety
        /// See `json_abi::free`.
        #[cfg_attr(target_arch = "wasm32", no_mangle)]
        pub unsafe extern "C" fn wg_free(ptr: *mut u8, len: usize) {
            $crate::free(ptr, len)
        }
        $(/// # Safety
        /// See `json_abi::answered`.
        #[cfg_attr(target_arch = "wasm32", no_mangle)]
        pub unsafe extern "C" fn $name(ptr: *const u8, len: usize) -> *mut u8 {
            $crate::answered(ptr, len, $by)
        })+
    };
}
