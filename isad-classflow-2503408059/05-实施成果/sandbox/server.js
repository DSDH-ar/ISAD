/* 极简静态服务器，仅用于本地自测：node sandbox/server.js
   端口 8765，根目录为 05-实施成果/ */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

http.createServer(function(req, res){
  const rel = decodeURIComponent(req.url.split("?")[0]);
  let file = path.join(ROOT, rel === "/" ? "/sandbox/test.html" : rel);
  if(!file.startsWith(ROOT)){ res.writeHead(403); res.end("forbidden"); return; }
  fs.readFile(file, function(err, buf){
    if(err){ res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"}); res.end("404 " + rel); return; }
    res.writeHead(200, {"Content-Type": TYPES[path.extname(file)] || "application/octet-stream"});
    res.end(buf);
  });
}).listen(8765, function(){
  console.log("ClassFlow 自测页： http://localhost:8765/sandbox/test.html");
});
