import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, mkdtempSync, rmSync, cpSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync} from "node:child_process";

test("client includes both licences and credits byte for byte", () => {
  const cwd = mkdtempSync(join(tmpdir(), "colony-notices-"));
  try {
    const notices = ["LICENSE", "LICENSE-ASSETS.md", "ATTRIBUTIONS.md"];
    for (const file of [...notices, "package.json", "index.html", "style.css", "src", "assets"])
      cpSync(file, join(cwd, file), {recursive: true});
    execFileSync(process.execPath, [join(process.cwd(), "scripts/package.js")], {cwd});
    for (const file of notices) {
      const original = readFileSync(file);
      assert.ok(original.length);
      assert.deepEqual(readFileSync(join(cwd, "public", file)), original);
    }
  } finally {
    rmSync(cwd, {recursive:true, force:true});
  }
});
