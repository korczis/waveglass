// The squitters every airliner sends unasked, twice a second, to whoever listens.
compose([base("modulation/mode-s"), #{
  label: "Mode S", category: "aircraft",
  about: "The transponder of an aircraft. It says its flight, height, speed and place to anyone in sight of it, a part in each message, several times a second.",
  fields: [
    #{ name: "id" }, #{ name: "callsign" }, #{ name: "altitude" }, #{ name: "speed" },
    #{ name: "track" }, #{ name: "climb" }, #{ name: "latitude" }, #{ name: "longitude" },
  ],
  // one that says nothing for a minute has flown out of reach or has landed: it leaves the list and the map
  silent_s: 60,
  // three invented aircraft over the Atlantic, four messages each: callsign, velocity, and the even
  // and the odd half of a position; the values are the first one's
  example: #{ frames: [
    "8df00001234c9371c31820eb04f8", "8df000019901bc09e00400edf06b", "8df0000158b9821112f40ec44d0f", "8df0000158b98590c91f01046182",
    "8df00002234c9372c32820caf162", "8df000029904a29cc854001fc611", "8df00002583d023bbd17e54364b7", "8df00002583d05babd41fe272d5d",
    "8df00003234c9373c338207f0e13", "8df000039904470f402c0023d18b", "8df00003582141dddf05f984d0df", "8df000035821455e71307ff7df1b",
  ], values: #{ id: 15728641, callsign: "SIM101", altitude: 36000, speed: 450, track: 80, climb: 0, latitude: 45.1, longitude: -30.2 } },
  sources: ["https://mode-s.org/1090mhz/content/ads-b/1-basics.html"],
}])
