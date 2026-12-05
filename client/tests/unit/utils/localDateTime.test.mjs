import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("preserves UTC instants and guards DST transitions in the browser's local zone", () => {
    const sourcePath = resolve(process.cwd(), "src/utils/localDateTime.ts");
    // A separate process ensures TZ applies to Date even when Vitest uses worker threads.
    const script = `
        const assert = require('node:assert/strict');
        const fs = require('node:fs');
        const ts = require('typescript');
        const output = ts.transpileModule(fs.readFileSync(${JSON.stringify(sourcePath)}, 'utf8'), {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }
        }).outputText;
        const api = {};
        new Function('exports', output)(api);
        const { toDateTimeLocal: format, parseLocalDateTime: parse } = api;
        for (const [utc, local] of [
            ['2026-12-01T10:00:00Z', '2026-12-01T11:00'],
            ['2027-07-01T10:00:00Z', '2027-07-01T12:00'],
            ['2027-03-28T00:30:00Z', '2027-03-28T01:30'],
            ['2027-03-28T01:30:00Z', '2027-03-28T03:30']
        ]) {
            assert.equal(format(utc), local);
            assert.equal(parse(local).getTime(), Date.parse(utc));
        }
        for (const original of [
            '2027-10-31T00:30:23.456Z',
            '2027-10-31T01:30:23.456Z',
            '2026-12-01T10:00:23.456Z'
        ]) assert.equal(parse(format(original), original).toISOString(), original);
        assert.throws(() => parse('2027-03-28T02:30'), /zmiany czasu/);
        assert.throws(() => parse('2027-10-31T02:30'), /dwukrotnie/);
        assert.throws(() => parse('2027-10-31T02:30', '2027-10-31T03:30:00Z'), /dwukrotnie/);
        assert.throws(() => parse('2027-02-31T12:00'));
        assert.throws(() => parse(''));
        assert.equal(format(null), '');
        assert.equal(format('invalid'), '');
        assert.equal(parse('2026-12-01T12:00', '2026-12-01T10:00:23.456Z').toISOString(), '2026-12-01T11:00:00.000Z');
        process.stdout.write('ok');
    `;
    expect(
        execFileSync(process.execPath, ["--input-type=commonjs", "-e", script], {
            env: { ...process.env, TZ: "Europe/Warsaw" },
            encoding: "utf8",
        })
    ).toBe("ok");
});
