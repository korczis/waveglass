// What a link asked of a radio far away. Others may be listening to it, so opening the link never tunes it: this card
// says what was asked and tunes to it with one press. It is gone once pressed or dismissed, and once the radio is
// tuned otherwise, by whoever. A link to the page's own radio tunes it, as the README says; the card is not for it.
//
//   const offer = WaveglassOffer({ $, say, go })     go(ask) tunes the radio to what was asked
//   offer.asks(ask)                { id, … }: what a link asked of the radio `id`; it waits until that radio is shown
//   offer.of(id)                   that, as long as nobody answered it; null for another radio
//   offer.show({ name, at, tuning })  the card: what was asked, the MHz the radio stays at, and how it is tuned
//   offer.hide()                   no card, but what was asked still waits: only the radio's key may tune it
//   offer.moved(tuning)            how the radio is tuned now: another tuning than under the card ends it
//   offer.end()                    answered
//   WaveglassOffer.stands({ hz, mode }, now, same)   whether the radio is where the link would bring it
(function () {
  window.WaveglassOffer = ({ $, say, go }) => {
    let ask = null;
    let under = ''; // how the radio was tuned when the card came
    const hide = () => $('offer').classList.add('hidden');
    function end() {
      ask = null;
      under = '';
      hide();
    }
    const of = (id) => (ask && ask.id === id ? ask : null);
    function moved(tuning) { if (under && under !== tuning) end(); }
    $('offer-yes').addEventListener('click', () => {
      const its = ask;
      end(); // what comes of it is said by the radio, or by the card that asks to take it over
      return go(its);
    });
    $('offer-no').addEventListener('click', end);
    return { of, moved, hide, end,
      asks(its) { ask = its; },
      show({ name, at, tuning }) {
        moved(tuning); // tuned otherwise while its connection was away
        if (!ask) return;
        under = tuning;
        $('offer-text').textContent = say('The link asked for {1}. This radio stays at {2} MHz until you press: others may be listening to it.', name, at);
        $('offer-yes').textContent = say('Tune to {1}', name);
        $('offer').classList.remove('hidden');
      } };
  };
  /** `same` says whether two names are one receiver. A link that names none is content with any. */
  window.WaveglassOffer.stands = ({ hz, mode }, now, same) => hz === now.hz && (!mode || same(mode, now.mode));
})();
