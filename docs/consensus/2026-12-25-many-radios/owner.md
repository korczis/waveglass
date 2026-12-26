# What the owner asked and decided, 2026-12-25

Verbatim, in the order it came:

> jedna app musi podporovat vice radios, kazde vlastni worker / thread, navic musi byt mozne v ui
> dynamicky pridavat / odebirat / konfigurovat / zapinat / vypinat radia a jejich nastaveni by melo byt
> mozne persist

> porad se s vice ai, jak to nejlepe ciste rhai, extensible, configurable, pluble, hackable friendly udelat,
> nezapomen na testy, benchmarky, examply, docs, ui/ux/dx promo ..

> rozsir algoglyph o potrebne algoritmy, walk an extra mile, zlepsuj

Two decisions, asked and answered in the session (AskUserQuestion):

| Question | Answer |
| --- | --- |
| Jak to postavit? (server je v Pythonu a nové moduly v Pythonu pravidlo zakazuje) | Rust správce, proces na rádio |
| Kdo smí v UI rádia přidávat, odebírat, zapínat, vypínat a měnit jejich uložené nastavení? | Jen s klíčem správce |

Rejected by those answers: threads inside today's Python server, porting the whole server to Rust
first, and management open to everybody on the network.

Added later the same day, verbatim:

> radios by melo byt mozne chytre v ui/api/mcp/... bridgenout na mcp stream, server sent events, websocket,
> takze to muze konzumovat vice lidi
> user interface by melo mit production grade page pro konfiguraci, konfigurace by se mela dat ulozit
