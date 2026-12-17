// Local matchmaking server for online-play tests. Open the game with ?peerhost=127.0.0.1&peerport=9000
const http = require('http');
const express = require('express');
const { ExpressPeerServer } = require('peer');
const app = express();
const server = http.createServer(app);
app.use('/', ExpressPeerServer(server, { path: '/', allow_discovery: false }));
server.listen(9000, '127.0.0.1', () => console.log('PeerJS test server on 127.0.0.1:9000'));
