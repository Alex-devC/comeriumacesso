"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { resolve } = require("node:path");
const { readFile, rm } = require("node:fs/promises");
const { test } = require("node:test");
const { setTimeout: delay } = require("node:timers/promises");

const executable = resolve(__dirname, "../Build/comerium-acesso.exe");

function launch(environment, arguments_ = []) {
  const child = spawn(executable, arguments_, {
    cwd: tmpdir(),
    env: {
      ...process.env,
      PATH: "",
      NODE_ENV: "production",
      HOST: "127.0.0.1",
      CORS_ORIGINS: "",
      CORS_CREDENTIALS: "false",
      // Packaging checks must run without local PostgreSQL or credentials.
      DATABASE_PROVIDER: "postgresql",
      DB_HOST: "127.0.0.1",
      DB_PORT: "1",
      DB_NAME: "comerium_package_smoke",
      DB_USER: "package_smoke",
      DB_PASSWORD: "PRIVATE_TEST_PASSWORD",
      DB_CONNECTION_TIMEOUT_MS: "300",
      DB_SSL: "false",
      ...environment,
    },
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const output = { text: "" };
  child.stdout.on("data", (data) => {
    output.text += data;
  });
  child.stderr.on("data", (data) => {
    output.text += data;
  });
  return { child, output };
}

async function unusedPort() {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((done) => server.close(done));
  return port;
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

test(
  "Windows program serves liveness and unavailable readiness without Node on PATH or the app working directory",
  { skip: process.platform !== "win32", timeout: 65000 },
  async () => {
    const port = await unusedPort();
    const { child, output } = launch({ PORT: String(port) });
    try {
      let live;
      for (let attempt = 0; attempt < 600; attempt++) {
        assert.equal(child.exitCode, null, output.text);
        try {
          live = await fetch(`http://127.0.0.1:${port}/health`, {
            signal: AbortSignal.timeout(500),
          });
          break;
        } catch {
          await delay(50);
        }
      }
      assert(live, output.text || "The packaged API did not become available.");
      assert.equal(live.status, 200);
      assert.deepEqual(await live.json(), { status: "ok" });
      const ready = await fetch(`http://127.0.0.1:${port}/health/ready`, {
        signal: AbortSignal.timeout(2000),
      });
      assert.equal(ready.status, 503);
      const diagnostic = await ready.json();
      assert.equal(diagnostic.statusCode, 503);
      assert.equal(
        diagnostic.message,
        "Aplicação não está pronta: banco de dados indisponível.",
      );
      assert(!JSON.stringify(diagnostic).includes("PRIVATE_TEST_PASSWORD"));
      assert(!output.text.includes("PRIVATE_TEST_PASSWORD"));
    } finally {
      await stop(child);
    }
  },
);

test(
  "Windows program rejects invalid configuration without exposing its value",
  { skip: process.platform !== "win32", timeout: 65000 },
  async () => {
    const { child, output } = launch({ PORT: "PRIVATE_INVALID_PORT" });
    const timeout = setTimeout(() => child.kill(), 60000);
    try {
      const [code] = await once(child, "exit");
      assert.equal(code, 1, output.text);
      assert(output.text.includes("PORT"));
      assert(!output.text.includes("PRIVATE_INVALID_PORT"));
    } finally {
      clearTimeout(timeout);
      await stop(child);
    }
  },
);

test(
  "Screenshot captures 120 background frames as PNG and shuts down its API",
  { skip: process.platform !== "win32", timeout: 40000 },
  async (context) => {
    // Include spaces and Unicode to exercise native argument/path handling.
    const file = resolve(__dirname, "../shots/test captura ação.png");
    await rm(file, { force: true });
    const port = await unusedPort();
    const { child, output } = launch({ PORT: String(port) }, [
      "--screenshot",
      file,
    ]);
    context.after(() => stop(child));
    const [code] = await once(child, "exit");
    assert.equal(code, 0, output.text);
    const frames = /after (\d+) paint frames/.exec(output.text);
    assert(frames && Number(frames[1]) >= 120, output.text);
    const png = await readFile(file);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), 1120);
    assert.equal(png.readUInt32BE(20), 740);
    await assert.rejects(fetch(`http://127.0.0.1:${port}/health`));
  },
);

test(
  "Missing PNG argument and unsupported options fail before starting the API",
  { skip: process.platform !== "win32", timeout: 10000 },
  async () => {
    for (const args of [
      ["--screenshot"],
      ["--screenshot", "bad.jpg"],
      ["--unknown"],
    ]) {
      const { child, output } = launch({}, args);
      const [code] = await once(child, "exit");
      assert.equal(code, 2, output.text);
      assert(output.text.includes("Usage:"));
    }
  },
);

test(
  "Screenshot displays unavailable database readiness and still saves its PNG",
  { skip: process.platform !== "win32", timeout: 40000 },
  async (context) => {
    const file = resolve(__dirname, "../shots/database-unavailable.png");
    const port = await unusedPort();
    const { child, output } = launch(
      {
        PORT: String(port),
        DB_NAME: "comerium_missing_screenshot",
        DB_PASSWORD: "PRIVATE_INVALID_PASSWORD",
        DB_CONNECTION_TIMEOUT_MS: "300",
      },
      ["--screenshot", file],
    );
    context.after(() => stop(child));
    const [code] = await once(child, "exit");
    assert.equal(code, 0, output.text);
    const png = await readFile(file);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert(!output.text.includes("PRIVATE_INVALID_PASSWORD"));
    assert(!output.text.includes("comerium_missing_screenshot"));
    await assert.rejects(fetch(`http://127.0.0.1:${port}/health`));
  },
);

test(
  "Diagnostic capture uses a free local port when the configured port is occupied",
  { skip: process.platform !== "win32", timeout: 40000 },
  async (context) => {
    const occupied = createServer();
    occupied.listen(0, "127.0.0.1");
    await once(occupied, "listening");
    context.after(() => new Promise((done) => occupied.close(done)));
    const port = occupied.address().port;
    const file = resolve(__dirname, "../shots/occupied-port.png");
    const { child, output } = launch({ PORT: String(port) }, [
      "--screenshot",
      file,
    ]);
    context.after(() => stop(child));
    const [code] = await once(child, "exit");
    assert.equal(code, 0, output.text);
    assert.equal(
      (await readFile(file)).subarray(0, 8).toString("hex"),
      "89504e470d0a1a0a",
    );
  },
);

test(
  "Unwritable screenshot destination reports failure and releases the port",
  { skip: process.platform !== "win32", timeout: 40000 },
  async (context) => {
    const port = await unusedPort();
    // shots is a directory: the parent exists, but it cannot be a PNG file.
    const file = resolve(__dirname, "../shots/test captura ação.png");
    const { mkdir } = require("node:fs/promises");
    await rm(file, { force: true });
    await mkdir(file);
    context.after(() => rm(file, { recursive: true, force: true }));
    const { child, output } = launch({ PORT: String(port) }, [
      "--screenshot",
      file,
    ]);
    context.after(() => stop(child));
    const [code] = await once(child, "exit");
    assert.equal(code, 1, output.text);
    assert(output.text.includes("Screenshot failed:"));
    await assert.rejects(fetch(`http://127.0.0.1:${port}/health`));
  },
);
