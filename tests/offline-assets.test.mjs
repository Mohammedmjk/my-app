import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'public/offline/manifest.json'), 'utf8'));
const entries = Object.entries(manifest.sections);

const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const SAMPLE_RATES = {
  mpeg1: [44100, 48000, 32000],
  mpeg2: [22050, 24000, 16000],
  mpeg25: [11025, 12000, 8000],
};

function mp3DurationSeconds(buffer) {
  let frames = 0;
  let samples = 0;
  let sampleRate = 0;
  for (let i = 0; i + 4 < buffer.length; i++) {
    if (buffer[i] !== 0xff || (buffer[i + 1] & 0xe0) !== 0xe0) continue;
    const versionBits = (buffer[i + 1] >> 3) & 0x3;
    const layerBits = (buffer[i + 1] >> 1) & 0x3;
    if (versionBits === 1 || layerBits !== 1) continue;
    const mpeg1 = versionBits === 3;
    const brIndex = (buffer[i + 2] >> 4) & 0xf;
    const srIndex = (buffer[i + 2] >> 2) & 0x3;
    const rates = mpeg1 ? SAMPLE_RATES.mpeg1 : versionBits === 2 ? SAMPLE_RATES.mpeg2 : SAMPLE_RATES.mpeg25;
    const bitrateKbps = BITRATES[mpeg1 ? 1 : 2][brIndex];
    if (!bitrateKbps || srIndex === 3) continue;
    sampleRate = rates[srIndex];
    const padding = (buffer[i + 2] >> 1) & 0x1;
    const coefficient = mpeg1 ? 144 : 72;
    const frameLength = Math.floor((coefficient * bitrateKbps * 1000) / sampleRate) + padding;
    frames++;
    samples += mpeg1 ? 1152 : 576;
    i += frameLength - 1;
  }
  assert.ok(frames > 100, 'mp3 should contain a plausible number of frames');
  return { frames, seconds: samples / sampleRate };
}

test('manifest lists only sections that ship an audio file', () => {
  assert.ok(entries.length > 0, 'manifest must contain at least one bundled recording');
  for (const [id, track] of entries) {
    assert.match(id, /^sec-\d\d-[a-z0-9-]+$/, `unexpected section id: ${id}`);
    assert.equal(track.file, `offline/audio/${id}.mp3`, `file path must follow the id: ${id}`);
    assert.ok(track.bytes > 0, `${id} declares a zero byte size`);
    assert.ok(track.durationSeconds > 0, `${id} declares a zero duration`);
  }
});

test('every bundled recording exists in source, shipped bundle and matches its size', () => {
  for (const [id, track] of entries) {
    for (const base of ['public', 'dist']) {
      const file = join(root, base, track.file);
      assert.ok(existsSync(file), `${base}/${track.file} is missing`);
      const size = statSync(file).size;
      assert.equal(size, track.bytes, `${base}/${track.file} is ${size} bytes, manifest says ${track.bytes}`);
    }
  }
});

test('bundled recordings are real mp3 audio with the declared duration', () => {
  for (const [id, track] of entries) {
    const buffer = readFileSync(join(root, 'public', track.file));
    let start = 0;
    if (buffer.subarray(0, 3).toString('latin1') === 'ID3') {
      const size = ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
      start = 10 + size;
    }
    assert.equal(buffer[start], 0xff, `${id} does not start with an mp3 frame sync`);
    assert.equal(buffer[start + 1] & 0xe0, 0xe0, `${id} does not start with an mp3 frame sync`);
    const { seconds } = mp3DurationSeconds(buffer.subarray(start));
    const drift = Math.abs(seconds - track.durationSeconds);
    assert.ok(drift <= 2, `${id} plays ${seconds.toFixed(1)}s but the manifest says ${track.durationSeconds}s`);
  }
});

test('the shipped Android assets carry the same recordings', { skip: !existsSync(join(root, 'android/app/src/main/assets/www/offline/manifest.json')) && 'android assets were not built' }, () => {
  const assets = join(root, 'android/app/src/main/assets/www');
  for (const [id, track] of entries) {
    const file = join(assets, track.file);
    assert.ok(existsSync(file), `android asset ${track.file} is missing`);
    assert.equal(statSync(file).size, track.bytes, `android asset ${track.file} differs from the manifest`);
    assert.ok(id.length > 0);
  }
});

test('the built bundle is present and self-contained', { skip: !existsSync(join(root, 'dist/index.html')) && 'dist was not built' }, () => {
  const html = readFileSync(join(root, 'dist/index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0, 'index.html must load at least one script');
  for (const src of scripts) {
    assert.ok(existsSync(join(root, 'dist', src.replace(/^\//, ''))), `${src} referenced by index.html is missing`);
  }
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(html), 'the bundle must not reference remote hosts');
});
