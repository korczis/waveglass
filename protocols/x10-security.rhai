// The sensors and remotes of X10 alarms: the keying of the X10 remotes, and another frame. Byte 0 is the
// number of the device and byte 1 the same with its low four bits turned over; byte 2 is the message and
// byte 3 its complement. So no frame is both this and an X10 remote's.
// The prose of the 1997 text says that both pairs keep four bits; every frame it lists turns over eight in one.
// Messages (their code, turned about): 4 a contact or a motion sensor of the old kind in alarm, 132 back to
// normal; 12 and 140 the same of the new kind; 6 armed, 134 disarmed, 70 and 198 lights on and off; 34 panic.
// What a message means depends on the device, so it is shown as its number.
// Newer sensors send nine bits more after the frame, which never change: they are left out.
compose([base("modulation/ook-433"), base("coding/pairs"), base("framing/checked"), #{
  label: "X10 Security", category: "security",
  about: "Door contacts, motion sensors and pendants of X10 alarms. Each sends its number and a message, both with a check. This page only listens: nothing here can send or silence one.",
  models: ["X10 DW534", "X10 SP554A", "X10 MS10A", "X10 DS10A", "X10 KF574", "X10 SH624"],
  line: #{ zero: [560, 560], one: [560, 1670], mark: [8950, 4480], tolerance: 0.3 },
  frame: #{ bits: 32, tail: 9 },
  fields: [field("id", 8), check(8), field("message", 8), check(8)],
  checks: [xor(8, #{ over: [0, 8], xor: 15 }), xor(8, #{ over: [16, 8], xor: 255 })],
  // the pendant of the 1997 text, armed
  example: #{ raw: "535c06f9", values: #{ id: 83, message: 6 } },
  sources: [
    "https://github.com/merbanan/rtl_433_tests/tree/b10ed32dc7453d1e5b433d57ddda144a541901d5/tests/x10_sec",
    "http://linuxha.com/athome/common/x10.rf.html",
    "http://web.archive.org/web/2010/http://www.wgldesigns.com/protocols/w800rf32_protocol.txt",
    "http://web.archive.org/web/2010/http://www.wgldesigns.com/w800.html",
    "https://github.com/ricks03/w800rf32_security",
  ],
}])
