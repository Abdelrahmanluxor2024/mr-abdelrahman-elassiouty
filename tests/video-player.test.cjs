const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(path) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(js, { exports, require: () => { throw new Error('no deps'); }, console, URL });
  return exports;
}

const { resolveVideoSource, getVideoSource } = load('src/lib/video-url.ts');

test('YouTube links resolve to the privacy-enhanced embed', () => {
  for (const src of [
    'https://www.youtube.com/watch?v=zOjov-2OZ0E',
    'https://youtu.be/zOjov-2OZ0E?t=2',
    'https://youtube.com/shorts/zOjov-2OZ0E',
    'https://youtube.com/embed/zOjov-2OZ0E',
    'https://www.youtube.com/live/zOjov-2OZ0E',
  ]) {
    const result = resolveVideoSource(src);
    assert.equal(result.kind, 'youtube');
    assert.equal(result.id, 'zOjov-2OZ0E');
    assert.match(result.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\/zOjov-2OZ0E\?/);
    assert.match(result.embedUrl, /controls=0&enablejsapi=1&rel=0/);
  }
});

test('Vimeo links resolve to a provider iframe (not a YouTube id)', () => {
  const player = resolveVideoSource('https://player.vimeo.com/video/1214888390?title=0&byline=0');
  assert.equal(player.kind, 'vimeo');
  assert.equal(player.id, '1214888390');
  assert.equal(player.embedUrl, 'https://player.vimeo.com/video/1214888390?title=0&byline=0&portrait=0&badge=0&autopause=0&playsinline=1');

  const watch = resolveVideoSource('https://vimeo.com/1214888390');
  assert.equal(watch.kind, 'vimeo');
  assert.equal(watch.id, '1214888390');
});

test('legacy iframe markup in video_url is unwrapped', () => {
  const html = '<iframe src="https://player.vimeo.com/video/1214888390?title=0&byline=0&portrait=0&badge=0&autopause=0&player_id=0&app_id=58479" width="1280" height="720"></iframe>';
  const result = resolveVideoSource(html);
  assert.equal(result.kind, 'vimeo');
  assert.equal(result.id, '1214888390');

  const youtubeHtml = '<iframe src="https://www.youtube.com/embed/zOjov-2OZ0E"></iframe>';
  assert.equal(resolveVideoSource(youtubeHtml).kind, 'youtube');
});

test('VdoCipher player links resolve to a provider iframe', () => {
  const result = resolveVideoSource('https://player.vdocipher.com/v1/?ottdata=abc123');
  assert.equal(result.kind, 'iframe');
  assert.equal(result.embedUrl, 'https://player.vdocipher.com/v1/?ottdata=abc123');
  assert.equal(getVideoSource('https://player.vdocipher.com/v1/?ottdata=abc123').embed, true);
});

test('HLS playlists are detected for hls.js', () => {
  const result = resolveVideoSource('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
  assert.equal(result.kind, 'hls');
  assert.equal(result.src, 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
});

test('direct files and signed CDN urls stay HTML5', () => {
  const mp4 = resolveVideoSource('https://example.com/lesson.mp4?token=abc');
  assert.equal(mp4.kind, 'file');
  assert.equal(mp4.src, 'https://example.com/lesson.mp4?token=abc');
  assert.equal(mp4.mime, 'video/mp4');
  assert.equal(resolveVideoSource('https://example.com/lesson.webm').kind, 'file');
  assert.equal(resolveVideoSource('https://cdn.example.com/stream/abc123').kind, 'file');
});

test('unsafe or malformed sources are rejected', () => {
  for (const src of ['', '   ', 'javascript:alert(1)', 'http://youtube.com/watch?v=zOjov-2OZ0E', 'invalid', 'https://youtube.com/watch?v=bad', 'https://vimeo.com/not-a-video']) {
    assert.equal(resolveVideoSource(src).kind, 'invalid', src);
  }
});

test('getVideoSource keeps its backwards-compatible shape', () => {
  assert.equal(getVideoSource('https://www.youtube.com/watch?v=zOjov-2OZ0E').embed, true);
  assert.equal(getVideoSource('https://player.vimeo.com/video/1214888390').embed, true);
  assert.equal(getVideoSource('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8').embed, false);
  assert.equal(getVideoSource('https://example.com/lesson.mp4').embed, false);
  assert.equal(getVideoSource('http://youtube.com/watch?v=zOjov-2OZ0E').src, '');
});
