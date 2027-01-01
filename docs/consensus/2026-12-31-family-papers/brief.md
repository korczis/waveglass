# Review: the articles still to be written, and how none becomes a copy of another

You are one of three independent reviewers from different makers. Everything you need is below; do not run tools or look
at files. Be concrete, do not praise, stay under 700 words.

waveglass is an open-source software-defined radio in the browser (Rust server, a public demo with invented stations).
Its site has a page for each thing its data holds, in English and Czech. The owner's rule says: each article of a DSP
stage, a mode and a device protocol is a paper: an abstract, at least 2500 words, 5 numbered equations, 5 cited works found by their
DOI, two interactive labs with tasks the page judges itself, limits, a conclusion. A gate holds it. 58 articles are missing:

- 1 stage, `symbols`: the receiver of single-carrier symbols (matched filter, timing, carrier, decision).
- 15 modes, all read by that one stage: BPSK, pi/2-BPSK, DBPSK, QPSK, DQPSK, pi/4-DQPSK, 8-PSK, 3pi/8-8PSK, D8PSK, 4-QAM, 16-QAM,
  32-QAM, 64-QAM, 16-APSK, 32-APSK. Each differs by its constellation, its turn per symbol and its differential coding.
- 42 device protocols at 433 MHz: weather sensors (Acurite, Alecto, Ambient, Auriol, Bresser, LaCrosse, Oregon, Prologue, TFA, WH...),
  remotes (Dooya, HT600, KlikAanKlikUit, PT2262, X10...), two alarms (Visonic, Paradox). Each is a script of 20 to 40 lines: pulse and gap
  lengths, a frame of 24 to 80 bits, fields, a checksum or none, a recorded example and its sources. Many share one
  modulation (on-off keying) and one of four line codes. Each has a page already with 200 to 500 derived words, the frame drawn, fields and example.

The reason for this review, 2026-12-31: many pages hold little, they do not show all that the program can do, and this is not documented.
A page judged only by its length invites padding: 42 texts that explain on-off keying 42 times.

Questions
1. For the 15 modes: what is there to say of each that is true of it alone, enough for a paper? Name the subject of each in one line, or say which
   should be one paper with the others as sections, and what their own pages then hold.
2. For the 42 protocols: the same. Which share a paper as a family (say by which property), and what must each device's own page hold beside it?
3. How should the gate change, if at all, so that a shared paper is allowed and a copied one is refused? Give a rule a program can judge.
4. In which order, if only ten can be written this week, and why?
