// What this radio has shown, remembered by the engine the MCP server also uses (native/survey, as
// wasm). Here is only the way to it: what counts as seen, heard or gone is decided there.
//
//   const survey = await WaveglassSurvey({ wasm, bands })
//   survey.see(frame)               a frame of the radio
//   survey.ask('emissions', {...})  an answer from what is remembered; throws what is wrong
//   await survey.watch(name, args)  the same as the tool: watches first, args.seconds long
//   survey.begin()                  another radio: forgets everything
(function (g) {
  g.WaveglassSurvey = async ({ wasm, bands, here = () => performance.now() / 1000, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)) }) => {
    const { call } = await g.WaveglassBands.interpreter(wasm);
    const tell = (op, q) => {
      const { ok, error } = call({ op, here: here(), ...q });
      if (error) throw new Error(error.message);
      return ok;
    };
    const begin = () => tell('begin', { bands });
    const ask = (question, args) => tell('ask', { question, args });
    begin();
    return { begin, ask, see: (frame) => tell('see', { frame }),
      async watch(question, args) {
        await sleep(tell('wait', { question, args }));
        return ask(question, args);
      } };
  };
})(globalThis);
