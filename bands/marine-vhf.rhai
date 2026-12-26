// Numbered channels with fixed jobs: a board, as on a ship's radio.
let jobs = #{
  "6": "Between ships, and with rescue aircraft", "13": "Bridge to bridge, safety of navigation",
  "16": "Distress, safety and calling", "70": "Digital selective calling, no speech",
};
let plan = channels(#{ from: 156.05, to: 157.4, step: 0.05 })
  + channels(#{ from: 156.025, to: 157.425, step: 0.05, first: 60 });
for i in 0..plan.len() { if plan[i].name in jobs { plan[i].about = jobs[plan[i].name]; } }

#{
  label: "Marine VHF", kind: "maritime",
  about: "Ships, ports and coast stations. Every channel has a number and a job, so the view is a board of channels; 16 is the one everybody watches.",
  mhz: 159.0, start: 156.8, mode: "nfm", step: 25000,
  plan: plan + [
    #{ name: "AIS 1", mhz: 161.975, about: "Ships' positions, as data" },
    #{ name: "AIS 2", mhz: 162.025, about: "Ships' positions, as data" },
  ],
  parts: [segment(156, 157.45, "Ships"), segment(160.6, 162.05, "Coast stations and AIS")],
}
