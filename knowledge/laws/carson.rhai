// Carson's rule: about 98 % of the power of an FM signal lies within this width.
#{
  name: #{ en: "Carson's rule", cs: "Carsonovo pravidlo" },
  formula: "B = 2 (Δf + fₘ)",
  needs: ["deviation", "highest_audio"], gives: "carson_bandwidth", within: 0.02,
  why: #{
    en: "The carrier swings by the deviation to each side, and the sidebands reach one highest modulating frequency further.",
    cs: "Nosná se vychyluje o zdvih na každou stranu a postranní pásma sahají ještě o nejvyšší modulační kmitočet dál.",
  },
  compute: |f| 2.0 * (f.deviation + f.highest_audio),
}
