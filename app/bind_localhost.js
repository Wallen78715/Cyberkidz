/* Loaded with `node --require` before the original backend starts (X-222).
 * The original server.js calls listen(port) with no address, which in Node means every network interface.
 * This makes such a call listen on 127.0.0.1 only, so nobody else on the network can reach the demonstration
 * backend. No file of the application is changed; an explicit address given by the application is respected. */
'use strict';
const net = require('net');
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...a) {
  if (typeof a[0] === 'number' && (a.length === 1 || typeof a[1] === 'function')) a.splice(1, 0, '127.0.0.1');
  return listen.apply(this, a);
};
