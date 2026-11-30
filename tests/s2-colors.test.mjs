// 시즌 2 화면 색이 밝은·어두운 모드에서 그대로인지 — 진짜 브라우저(Electron)로 계산값을 읽는다.
//  (2026-11-21 예고 색 시험 teaser-colors.test.mjs 의 시즌 2 쪽만 남겼다 — 2026-12-01 예고를 걷어내며 styles.css 어두운 모드 선택자의 :not(.s2-teaser) 를 뗐다.)
//  KIUGI_ELECTRON = electron.exe 위치가 있을 때만 돈다(없으면 건너뜀 — PGLITE_ENTRY 와 같은 방식).
//  지어낸 시각: tools/shots.cjs --set 색 이 작은 서버의 Date 머리글과 화면 시계를 12/15 21:00 에 멈춘다 — 진짜 오늘 날짜에 안 기댐.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exe = process.env.KIUGI_ELECTRON;
const skip = exe ? false : 'KIUGI_ELECTRON 이 없어 건너뜀(electron.exe 위치를 주면 돈다)';
const tool = fileURLToPath(new URL('../tools/shots.cjs', import.meta.url));
const readLog = (dir) => { const f = path.join(dir, '기록.log'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };

// 시즌 2 화면 — 2026-11-21(49fda6d)에 잰 값 그대로: [바탕, 글색, 초점 테두리(강조색)]
const S2 = { light: ['rgb(241, 235, 223)', 'rgb(42, 34, 25)', 'rgb(168, 64, 44)'], dark: ['rgb(21, 18, 14)', 'rgb(239, 230, 214)', 'rgb(224, 128, 95)'] };

test('시즌 2 화면의 밝은·어두운 바탕·글색과 키보드 초점 테두리(강조색)는 그대로', { skip, timeout: 240e3 }, () => {
  const out = mkdtempSync(path.join(tmpdir(), 'kiugi-colors-'));
  try {
    const run = spawnSync(exe, [tool, out, '--set', '색'], { encoding: 'utf8', timeout: 230e3 });
    assert.equal(run.status, 0, `도구가 멈춤 ${run.error?.message || ''}\n${readLog(out)}`);
    const recs = JSON.parse(readFileSync(path.join(out, '기록-색.json'), 'utf8'));
    for (const [scheme, [bg, color, accent]] of Object.entries(S2)) {
      const r = recs.find((x) => x.name === `색-${scheme}`);
      assert.ok(r?.colors, scheme);
      const c = r.colors;
      assert.equal(r.state.cls, '', '<html> 에 예고 클래스가 없다');
      assert.equal(c.dark, scheme === 'dark', '어두운 모드 흉내가 걸렸다');
      assert.deepEqual([c.htmlBg, c.bodyColor], [bg, color], `시즌 2 ${scheme} 바탕·글색`);
      assert.ok(c.focus.length > 10, '시즌 2 첫 화면의 Tab 자리');
      const solid = c.focus.filter((f) => f.outline.startsWith('solid'));
      assert.deepEqual([...new Set(solid.map((f) => f.outline))], [`solid 2px ${accent} 3px`], `시즌 2 ${scheme} 초점 테두리 = 강조색`);
      assert.deepEqual(r.errors, [], '콘솔 오류 없음');
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
