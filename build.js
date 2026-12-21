#!/usr/bin/env node
/* Gera dist/index.html com CSS e três scripts embutidos (um arquivo só). */
const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
let html = fs.readFileSync(path.join(root, "index.html"), "utf8");

const favicon = fs.readFileSync(path.join(root, "favicon.svg")).toString("base64");
html = html.replace(
  '<link rel="icon" type="image/svg+xml" href="favicon.svg">',
  '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,' + favicon + '">'
);

for (const name of ["sim.js", "sprites.js", "game.js"]) {
  const tag = '<script src="' + name + '"></script>';
  const code = fs.readFileSync(path.join(root, name), "utf8").replace(/<\/script/gi, "<\\/script");
  html = html.replace(tag, "<script>\n" + code + "\n</script>");
}

if (/<script src=/.test(html)) {
  console.error("sobrou um script externo no build");
  process.exit(1);
}

fs.mkdirSync(path.join(root, "dist"), { recursive: true });
fs.writeFileSync(path.join(root, "dist", "index.html"), html);
console.log("dist/index.html:", Buffer.byteLength(html), "bytes");
