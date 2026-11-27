"use strict";

const { createRequire } = require("node:module");
const { dirname, resolve } = require("node:path");
const { isSea } = require("node:sea");
const { spawn } = require("node:child_process");
const { mkdir } = require("node:fs/promises");
const { extname } = require("node:path");

// Keep the API's implementation, configuration and dependencies in api/.
// In a Node executable, require() only loads built-ins. Resolve the API from
// the executable's location, so starting it from any working directory works.
const arguments_ = process.argv.slice(2);
const directory = isSea() ? dirname(process.execPath) : __dirname;
const requireFile = createRequire(resolve(directory, "main.cjs"));
process.env.NODE_ENV ??= "production";

async function screenshot(file) {
  if (process.platform !== "win32")
    throw new Error("The native screenshot window currently requires Windows.");

  const output = resolve(file);
  await mkdir(dirname(output), { recursive: true });
  requireFile("../../api/node_modules/reflect-metadata");
  const { createApplication } = requireFile("../../api/dist/application.js");
  const { ConfigService } = requireFile(
    "../../api/node_modules/@nestjs/config",
  );
  const app = await createApplication();
  let window;
  try {
    const config = app.get(ConfigService);
    try {
      await app.listen(config.get("PORT"), config.get("HOST"));
    } catch (error) {
      if (error.code !== "EADDRINUSE") throw error;
      // A diagnostic capture can coexist with an already running API.
      // Normal startup still requires the configured port and never falls back.
      await app.listen(0, "127.0.0.1");
    }
    const address = app.getHttpServer().address();
    const host = ["0.0.0.0", "::"].includes(address.address)
      ? "127.0.0.1"
      : address.address;
    const url = `http://${host.includes(":") ? `[${host}]` : host}:${address.port}`;
    window = spawn(
      resolve(directory, "support/comerium-status.exe"),
      [output, url, String(process.pid)],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    window.stdout.pipe(process.stdout);
    window.stderr.pipe(process.stderr);
    await new Promise((done, reject) => {
      const timeout = setTimeout(() => {
        window.kill();
        reject(new Error("The screenshot window timed out."));
      }, 30000);
      window.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      window.once("exit", (code) => {
        clearTimeout(timeout);
        if (code === 0) done();
        else
          reject(
            new Error(`The screenshot window exited with status ${code}.`),
          );
      });
    });
  } finally {
    if (window && window.exitCode === null) window.kill();
    await app.close();
  }
}

if (arguments_.length === 0) {
  requireFile("../../api/dist/main.js");
} else if (
  arguments_.length === 2 &&
  arguments_[0] === "--screenshot" &&
  extname(arguments_[1]).toLowerCase() === ".png"
) {
  screenshot(arguments_[1]).catch((error) => {
    console.error("Screenshot failed:", error.message);
    process.exitCode = 1;
  });
} else {
  console.error(
    "Usage: comerium-acesso.exe [--screenshot <file.png>]. Configure the API through environment variables.",
  );
  process.exitCode = 2;
}
