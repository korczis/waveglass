// What a key of a fact means, once for every record. The order here is the order of every table.
//   unit       the base unit a value is written in; "" for a word or a bare number
//   inherits   a property of the whole family: what a record does not say it has from its folder, and a
//              signal from the one modulation it is sent with
let own = |key, en, cs, unit| #{ key: key, label: #{ en: en, cs: cs }, unit: unit };
let family = |key, en, cs, unit| #{ key: key, label: #{ en: en, cs: cs }, unit: unit, inherits: true };

[
  // the modulation
  own.call("emission", "Class of emission", "Druh vysílání", ""),
  family.call("constant_envelope", "Constant envelope", "Stálá obálka", ""),
  family.call("states", "States a symbol chooses from", "Stavů, z nichž symbol vybírá", ""),
  family.call("bits_per_symbol", "Bits in a symbol", "Bitů v symbolu", "bit"),
  family.call("modulation_index", "Modulation index", "Modulační index", ""),
  own.call("bt", "Gaussian filter, bandwidth times symbol time", "Gaussův filtr, šířka pásma krát doba symbolu", ""),
  own.call("roll_off", "Roll-off of the pulse filter", "Činitel rozšíření pásma pulzního filtru (roll-off)", ""),
  // its pace
  own.call("symbol_rate", "Symbol rate", "Symbolová rychlost", "baud"),
  own.call("bit_rate", "Gross bit rate", "Hrubá přenosová rychlost", "bit/s"),
  own.call("chip_rate", "Chip rate", "Čipová rychlost", "chip/s"),
  own.call("spreading_factor", "Spreading factor", "Činitel rozprostření", ""),
  own.call("hop_rate", "Hops in a second", "Skoků za sekundu", "1/s"),
  // its place
  own.call("channel_spacing", "Channel spacing", "Odstup kanálů", "Hz"),
  own.call("range_channels", "Number of channels", "Počet kanálů", ""),
  own.call("bandwidth", "Bandwidth", "Šířka pásma", "Hz"),
  own.call("carson_bandwidth", "Bandwidth by Carson's rule", "Šířka pásma podle Carsonova pravidla", "Hz"),
  own.call("deviation", "Peak deviation", "Největší kmitočtový zdvih", "Hz"),
  own.call("highest_audio", "Highest modulating frequency", "Nejvyšší modulační kmitočet", "Hz"),
  own.call("fsk_deviation", "Deviation of the outer tones", "Zdvih krajních tónů", "Hz"),
  own.call("subcarrier", "Subcarrier", "Pomocná nosná", "Hz"),
  own.call("pilot", "Pilot tone", "Pilotní tón", "Hz"),
  own.call("carriers", "Carriers", "Počet nosných", ""),
  own.call("carrier_spacing", "Spacing of the carriers", "Odstup nosných", "Hz"),
  // its frame
  own.call("frame_bits", "Bits in a frame", "Bitů v rámci", "bit"),
  own.call("frame_duration", "Length of a frame", "Délka rámce", "s"),
  own.call("slot_duration", "Length of a time slot", "Délka časového slotu", "s"),
  own.call("repetition_period", "Repeats after", "Opakuje se po", "s"),
  own.call("preamble_bits", "Bits of the preamble", "Bitů preambule", "bit"),
  own.call("sync_word", "Synchronisation word", "Synchronizační slovo", ""),
  own.call("crc_bits", "Bits of the check", "Bitů zabezpečení", "bit"),
  own.call("crc_polynomial", "Polynomial of the check", "Polynom zabezpečení", ""),
  // its manners
  own.call("duty_cycle", "Share of time on the air", "Podíl času ve vysílání", "%"),
  own.call("transmit_power", "Transmitted power", "Vysílaný výkon", "W"),
]
