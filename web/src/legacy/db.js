// The staff routes in ./routes were moved unchanged from the old Express
// server and call `pool.query` / `pool.connect`. They get the new app's
// shared database pool, handed over by src/pages/api/legacy/[...path].ts.
// (A plain require/import between these old CommonJS files and the app's
// ES modules doesn't link up under the bundler, so it's passed this way.)
const shared = () => globalThis.__sellexLegacy;

module.exports = {
  query: (...args) => shared().db().query(...args),
  connect: () => shared().db().connect(),
  on: () => {},
};
