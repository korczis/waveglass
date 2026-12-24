// The browser suites' own requests (page.request) also run against production: a connection the
// host resets is opened again, up to three times. An HTTP answer, whatever its status, is never
// asked for twice, so a missing page still fails.
exports.patient = (page) => {
  const { request } = page;
  const get = request.get.bind(request);
  request.get = (url, options) => get(url, { maxRetries: 3, ...options });
  return page;
};
