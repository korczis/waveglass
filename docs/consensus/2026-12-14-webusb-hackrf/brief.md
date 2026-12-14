# Brief: a HackRF attached to the browser over WebUSB

waveglass is a browser SDR (static page on GitHub Pages plus an optional Python server that owns
a HackRF). The page already demodulates in a Web Worker with wasm (algoglyph's dsp: WFM with
stereo and RDS, NFM, AM; the WFM receiver plans its decimation for any input rate and takes the
channel offset). Today the page on Pages only runs a simulator; a real radio needs the server.

Proposal: the page drives a HackRF One directly over WebUSB (Chrome/Edge), no server.

1. `src/hackrf.js`: the libhackrf protocol over WebUSB. VID 0x1d50 PID 0x6089, configuration 1,
   interface 0, bulk IN endpoint 1. Vendor requests: SET_TRANSCEIVER_MODE 1 (value 0 off, 1 RX),
   SAMPLE_RATE_SET 6 (8 bytes: rate Hz u32 LE, divider u32 LE), BASEBAND_FILTER_BANDWIDTH_SET 7
   (value low 16 bits, index high 16), BOARD_ID_READ 14, VERSION_STRING_READ 15, SET_FREQ 16
   (8 bytes: MHz u32, Hz u32), AMP_ENABLE 17, SET_LNA_GAIN 19 (IN, index = gain, 1 byte back),
   SET_VGA_GAIN 20 (same). Samples: int8 interleaved I/Q. Several transferIn calls in flight
   (e.g. 4 x 256 KiB) to keep up with 2-10 Msps.
2. The main thread reads USB and transfers each buffer (zero copy) to the Worker; the Worker
   converts int8 to float, computes the spectrum (radix-2 FFT, averaged, one frame per ~50 ms)
   and runs the wasm WFM/NFM/AM receiver on the wideband IQ with offset = listen - centre.
   Defaults: 2.4 Msps (low USB and CPU cost), selectable up to 10 Msps.
3. UI: a "Radio: this browser's HackRF (USB)" source with a Connect button
   (navigator.usb.requestDevice, filter VID/PID); permission persists per origin (getDevices).
   Unsupported browser or Windows without WinUSB: the button explains why it cannot.
4. Tests: Playwright cannot attach a real USB device, so the e2e test installs a fake
   navigator.usb (addInitScript) that answers the protocol, records every control transfer and
   returns int8 IQ of a synthesized FM station (tone 1 kHz) at a known offset. The test checks
   the control transfers (frequency, rate, gains), the spectrum peak at the station, the audio
   tone via the existing analyser, SNR. Unit tests of the request encoding.
   Plus a manual proof with a real HackRF on a Linux machine with Chrome.
5. FFT in JS for now; later as an algoglyph ABI export.

Questions: what is wrong or missing (protocol details, buffer sizes, Chrome WebUSB limits on
macOS/Linux/Windows, sample-rate divider, filter bandwidth choice, back-pressure when the Worker
falls behind, stopping the radio on page close, security of WebUSB permission), and what would
you change? Be concrete; short numbered list.
