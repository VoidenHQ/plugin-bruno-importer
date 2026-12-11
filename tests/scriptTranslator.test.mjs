import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { transform } from "esbuild";

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

async function loadTs(relPath) {
  const source = await readFile(join(ROOT_DIR, relPath), "utf8");
  const { code } = await transform(source, { format: "esm", loader: "ts", target: "node20" });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { translateBruScript } = await loadTs("src/utils/scriptTranslator.ts");

test("bru.deleteVar maps to voiden.variables.unset", () => {
  const r = translateBruScript(`bru.deleteVar("token");`);
  assert.equal(r.safe, true);
  assert.match(r.body, /voiden\.variables\.unset\("token"\)/);
  assert.doesNotMatch(r.body, /bru\./);
});

test("bru.deleteAllVars maps to voiden.variables.clear", () => {
  const r = translateBruScript(`bru.deleteAllVars();`);
  assert.equal(r.safe, true);
  assert.match(r.body, /voiden\.variables\.clear\(\)/);
});

test("bru.deleteEnvVar maps to voiden.variables.unset", () => {
  const r = translateBruScript(`bru.deleteEnvVar("host");`);
  assert.equal(r.safe, true);
  assert.match(r.body, /voiden\.variables\.unset\("host"\)/);
});

test("bru.deleteAllEnvVars is not translated (would clear every runtime variable)", () => {
  const r = translateBruScript(`bru.deleteAllEnvVars();`);
  assert.equal(r.safe, false);
});

test("req.deleteHeader maps to voiden.request.headers.remove", () => {
  const r = translateBruScript(`req.deleteHeader("X-Debug");`);
  assert.equal(r.safe, true);
  assert.match(r.body, /voiden\.request\.headers\.remove\("X-Debug"\)/);
});

test("setHeader then deleteHeader translate together", () => {
  const r = translateBruScript(`req.setHeader("A", "1");\nreq.deleteHeader("A");`);
  assert.equal(r.safe, true);
  assert.match(r.body, /headers\.push\(/);
  assert.match(r.body, /headers\.remove\("A"\)/);
});

test("req.deleteHeaders with a literal array removes each name", () => {
  const r = translateBruScript(`req.deleteHeaders(["A", "B"]);`);
  assert.equal(r.safe, true);
  assert.match(r.body, /\["A", "B"\]\.forEach\(\(name\) => voiden\.request\.headers\.remove\(name\)\)/);
  assert.doesNotMatch(r.body, /req\./);
});

test("req.deleteHeaders with a non-literal argument falls back to unsafe", () => {
  assert.equal(translateBruScript(`req.deleteHeaders(names);`).safe, false);
});

test("bru.deleteAllVars tolerates whitespace inside the parens", () => {
  const r = translateBruScript(`bru.deleteAllVars( );`);
  assert.equal(r.safe, true);
  assert.match(r.body, /voiden\.variables\.clear\(\)/);
});

test("unset/remove inside a test() wrapper translate with the assertion", () => {
  const r = translateBruScript(`test("gone", function () {\n  bru.deleteVar("a");\n  expect(bru.getVar("a")).to.be.undefined;\n});`);
  assert.equal(r.safe, true);
  assert.match(r.body, /variables\.unset\("a"\)/);
  assert.match(r.body, /voiden\.assert\(voiden\.variables\.get\("a"\), "===", undefined, "gone"\)/);
});
