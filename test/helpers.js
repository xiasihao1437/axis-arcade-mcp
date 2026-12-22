import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tmpDir(prefix = 'xmgp-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** Write {name: content} into a new temp folder. */
export function makeFolder(files, dir = tmpDir()) {
  for (const [name, data] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data);
  }
  return dir;
}

export const BAD_BUNDLE = {
  'game/index.html': `<!doctype html><html><head><title>x</title>
<script src="https://cdn.example.com/lib.js"></script>
<script src="/js/main.js"></script></head><body>
<img src="/img/logo.png"><script src="missing.js"></script></body></html>`,
  'game/js/main.js': `top.location.href = "https://elsewhere.example";
var miner = new CoinHive.Anonymous("abc");
loadScript("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js");
document.cookie = "a=1";
fetch("https://api.tracker.example/collect");
alert("hi");`,
  'game/server.php': '<?php echo 1;',
  'game/meta.json': JSON.stringify({ title: '太空大冒险', description: '短', category: '', cover: 'cover.svg' }),
  'game/cover.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"></svg>',
};
