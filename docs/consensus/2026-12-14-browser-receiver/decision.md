# Decision: the live page demodulates in the browser

Brief: [brief.md](brief.md). Reviews: [codex](review-codex.md), [deepseek](review-deepseek.md).
Both answered from the brief and the diff alone.

## Taken

1. **Whole 20 ms blocks** (codex, medium). The server published whatever had gathered once it
   passed 20 ms, so a 2 MS/s read made larger items and the queue's 128 items no longer meant
   2.5 s. It now publishes exactly `IQ_BLOCK` bytes at a time; the server test reads the radio's
   queue and finds every item that size.
2. **A retune builds another receiver** (codex run 1, medium). The page's receiver key left out
   the listened frequency, so after a retune the station before's RDS name could linger. It now
   includes it, as the server's demodulator key does; the browser test retunes from 99.1 to
   97.7 MHz and sees no RDS, no pilot and the next station's tone, then back.
3. **No zeros for a keepalive** (codex run 1 and deepseek, both high). The stream wrote 400 zero
   bytes after 5 s without IQ, and the page demodulated them. It now ends after 10 s without IQ
   (`IQ_STALL_S`; opening the device takes about a second), the Worker reports that the server
   ended the stream, and the page shows it; a server test opens it with nothing listened to and
   sees it end.
4. **The receiver says where it runs.** The `receiver` tool answers `demodulated_in`: `server`
   from the stdio MCP server, `browser` from the page's WebMCP while this browser demodulates.
   The Station card says the same.

## Not taken, with the reason

- *A rate that is not a multiple of 400 kS/s aborts the radio worker* (deepseek 1): the server
  takes only 2, 4, 8, 10, 16 and 20 MS/s (`SAMPLE_RATES`), all multiples; the server's own
  receiver has the same condition.
- *No recovery for dropped IQ* (codex run 1, high) and *no backpressure* (deepseek 3): the Worker reads the next chunk only after it has demodulated
  the last, so a slow machine slows the TCP stream, and the server's bounded queue drops the
  oldest 20 ms; the player drops audio more than 0.8 s ahead and counts underruns on screen. A
  receiver fed a gap glitches once and recovers, as the server's does when the device overflows.
- *Clipping at full scale, 32767 against 32768* (deepseek 4): the channelizer's output is no
  larger than the HackRF's own full scale, where its 8-bit ADC already clips; the scale
  difference is 0.0003 dB.
- *The widest width sits at the channel's pass edge* (deepseek 5): the channel passes 130 kHz
  either side flat and stops at 190 kHz; the receiver's own filter then sets the width.
- *Readings only while playing* (deepseek 6): the browser's receiver runs only while it plays;
  without it there is no reading to show, as with the server's.

## Then

Done in this change: `/api/iq`, the switch, the 16-bit path in the page, WebMCP and MCP saying
where the receiver runs, tests on the simulated radio and on the HackRF.
Next: smoothing kernels only where a meter
is shown to be noisy.
