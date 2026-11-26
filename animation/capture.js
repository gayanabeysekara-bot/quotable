const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
(async () => {
  const mode = process.argv[2]; // 'stills' or 'video'
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + __dirname + '/scene.html');
  if (errs.length) { console.error(errs); process.exit(1); }
  const fps = 30, N = 20 * fps;
  const grab = async t => Buffer.from((await p.evaluate(t => { renderAt(t); return document.getElementById('c').toDataURL('image/png'); }, t)).split(',')[1], 'base64');
  if (mode === 'stills') {
    const want = (process.argv[3] || '1,6,10.5,14,19').split(',').map(Number);
    for (let i = 1; i <= N; i++) { const t = i / fps; const im = await (async()=>{ const hit = want.find(w => Math.abs(w - t) < 0.5 / fps); if (hit !== undefined) return grab(t); await p.evaluate(t => renderAt(t), t); })(); if (im) fs.writeFileSync(`still_${t.toFixed(1)}.png`, im); }
  } else {
    const ff = spawn('ffmpeg', ['-y', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-tune', 'animation', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', 'walk.mp4'], { stdio: ['pipe', 'ignore', 'inherit'] });
    for (let i = 0; i < N; i++) { const buf = await grab(i / fps); if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
  }
  if (errs.length) console.error(errs);
  await b.close();
})();
