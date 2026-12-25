// The demo's banner before the first paint. A radio's server gives the page at /, the public site
// under app/, and ?demo=1 asks for the demo anywhere: in those two cases the banner shows at once
// and nothing below it moves later. src/app.js then asks for the server and has the last word.
if (/\/app\/(index\.html)?$/.test(location.pathname) || new URLSearchParams(location.search).get('demo') === '1') {
  document.getElementById('demo-banner').classList.remove('hidden');
}
