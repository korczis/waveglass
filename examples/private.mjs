// Whether a radio is private (WAVEGLASS_LISTEN=key), and what a program does with its key: it sends it as a bearer,
// and has no session. The key comes from the environment, so it stands in no history and no process list.
//
//   node examples/private.mjs [http://127.0.0.1:8073]
//     WAVEGLASS_LISTEN_KEY  the listening key; it listens and does nothing else
//     WAVEGLASS_TOKEN       the tuning token: with it the answer also says who is connected
const { WAVEGLASS_LISTEN_KEY: key = '', WAVEGLASS_TOKEN: token = '' } = process.env;
const server = process.argv[2] || 'http://127.0.0.1:8073';
const ask = async (path, shown) => {
  const answer = await fetch(new URL(path, server), shown ? { headers: { Authorization: `Bearer ${shown}` } } : {});
  return { ok: answer.ok, said: await answer.json() };
};
const bare = await ask('/api/status');
const isPrivate = !bare.ok && bare.said.listen === 'key';
if (isPrivate && !key && !token) {
  console.error('this radio is private: set WAVEGLASS_LISTEN_KEY');
  process.exit(1);
}
const { ok, said } = isPrivate ? await ask('/api/status', key || token) : bare;
if (!ok) {
  console.error(said.error);
  process.exit(1);
}
const connected = isPrivate && token ? (await ask('/api/connected', token)).said : null;
console.log(JSON.stringify({ private: isPrivate, station: said.station, mhz: said.params.freq / 1e6, connected }));
