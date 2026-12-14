# Decision: the channel width, 2026-12-14

Both reviewers confirmed the filter mapping against the pinned algoglyph ABI (WFM 50-130 kHz pass
and 110-190 kHz stop, under the 200 kHz composite limit; NFM pass 2-8 kHz; AM 2-16 kHz) and that
the defaults rebuild the receiver the page had before (220, 12 and 10 kHz).

**Taken, in the same change:**

1. A new mode right after a width change sent the old mode's width to the new receiver, which
   refused it (both, first finding). A tune that changes the mode now drops a pending width and
   any preview. The browser test presses `-` and `2` back to back and finds no error.
2. A refused tune left the slider, the label and the shading at the refused width (deepseek 2).
   A refusal now repaints the width in force.
3. A left edge pulled past the dial grew the channel again on the other side (deepseek 3). Each
   edge now moves its own way; past the dial it narrows the channel to the mode's least width.
   The browser test drags the left edge across the dial.
4. Every step of a gesture rebuilt the receiver, so its pilot lock and RDS restarted while a
   slider or an edge moved (deepseek 4). A gesture now previews and sends the width once, when the
   slider is released or the drag ends; the keys send each step. The demo no longer rebuilds its
   transmitters for a new width or mode: the air and the receiver have their own keys.
5. A link whose `bw` lay outside its mode's range left the page half-built (deepseek 5). The page
   holds it to the mode's range before the first tune; the browser test opens `m=nfm&bw=150` and
   gets 16 kHz.
6. A width off the mode's step put the slider and its label out of step (deepseek 6). The server
   and the demo keep the width on the mode's step (10 kHz WFM, 0.5 kHz NFM and AM), and the tool
   and OpenAPI descriptions say so.
7. At the narrowest width on a wide span the two 12 px handles overlapped (codex 2). They now
   share the room between the edges, at least 4 px each, and the graphic is touched only when it
   moves rather than ten times a second (deepseek 7).
8. The tests showed only that a neighbour is rejected, not that the station survives (codex 4).
   The receiver test now also holds the wanted carrier within 1 dB from the narrowest to the
   widest filter in every mode.
9. The page's table called a station's occupied bandwidth and the filter's width by one name
   (deepseek 8). It is `occupied` now, used only to fold a station's lobes into one signal; the
   filter's range comes from the server's limits.

**Not taken:**

- Folding the signals list by the filter's width (codex 3): the list folds a station's own lobes
  and sidebands, which depend on how the station transmits, not on the listener's filter.
- Per-mode bounds in the JSON schemas (deepseek 6): the range depends on the mode, and an
  `if`/`then` schema is not something MCP clients act on. The description and the refusal both
  name the mode's range.
- Clicks within a handle of an edge do not tune (deepseek 7): they start a drag, as they should.
- Narrower NFM and AM ranges (deepseek 9): the README says what the audio does instead. AM's audio
  stops at 4.5 kHz, so past 9 kHz a wider filter only lets more in. Under about 10 kHz an NFM
  filter clips a 5 kHz-deviation station. A drifting carrier still has a use for the room.

**Then, done:** the receiver changes its channel filter in place. algoglyph 4193b1f2 gives the
WFM, NFM and AM receivers `set_width` (and the channelizer `set_channel`), which replace only the
channel filters, and the ABI `ag_dsp_set_width`. The server and the demo call it for a new width
and build a new receiver only for a new mode, rate, channel or de-emphasis. The tests hold the
pilot's lock, the stereo share and the RDS name and count across a new width: algoglyph in Rust,
the server's receiver in Python, and both pages in the browser.

Found on the way: the demo's browser test once read Pop music as Rock music, one bit of block
B that a burst correction got wrong. algoglyph 59b0d209 takes PI and PTY, as receivers do, when
two groups in a row agree.

**Next:** the live page demodulates the server's IQ in a Worker.
