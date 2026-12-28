// Eighty numbered channels, as the regulator's licence VO-R/7/07.2023-4 lists them (article 2). The numbers
// do not follow the frequency: 23 stands above 24 and 25, and 41 to 80 lie below channel 1.
let jobs = #{
  "1": "Calling, then both move to a free channel", "9": "Emergencies", "10": "Traffic news", "19": "Traffic news",
  "80": "Calling by selective call",
};
let first = [
  26.965, 26.975, 26.985, 27.005, 27.015, 27.025, 27.035, 27.055, 27.065, 27.075, 27.085, 27.105, 27.115, 27.125,
  27.135, 27.155, 27.165, 27.175, 27.185, 27.205, 27.215, 27.225, 27.255, 27.235, 27.245,
];
let plan = [];
for i in 0..first.len() { plan.push(channel(`${i + 1}`, first[i])); }
plan += channels(#{ from: 27.265, to: 27.405, step: 0.01, first: 26 });
plan += channels(#{ from: 26.565, to: 26.955, step: 0.01, first: 41 });
for i in 0..plan.len() { if plan[i].name in jobs { plan[i].about = jobs[plan[i].name]; } }

#{
  label: "CB radio",
  about: "Citizens' band: 80 channels anybody may use without a licence. Speech is in FM on all of them; channels 1 to 40 may also carry AM and SSB.",
  mhz: 26.985, start: 26.965, mode: "waveglass.profile.analog.fm.citizens-band", step: 10000, rate: 2e6,
  plan: plan,
  parts: [segment(26.56, 26.96, "FM only"), segment(26.96, 27.41, "FM, AM and SSB")],
}
