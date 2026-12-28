// Co-op when a router blocks the direct way: the same test, all through the server. node tests/relay-coop.cjs
process.env.BLOCK = '1'; require('./coop.cjs');
