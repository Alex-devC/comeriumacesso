import {
  access,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { inject } from "postject";

const appDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const apiDirectory = resolve(appDirectory, "../api");
const requireApi = createRequire(resolve(apiDirectory, "package.json"));

function runNode(arguments_, cwd) {
  const result = spawnSync(process.execPath, arguments_, {
    cwd,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`Node exited with status ${result.status}.`);
}

try {
  const compiler = requireApi.resolve("typescript/bin/tsc");
  console.log("Compiling the NestJS API with api/tsconfig.build.json...");
  runNode([compiler, "--project", "tsconfig.build.json"], apiDirectory);

  await access(resolve(apiDirectory, "dist/main.js"));
  const outputDirectory = resolve(appDirectory, "dist");
  await mkdir(outputDirectory, { recursive: true });
  await copyFile(
    resolve(appDirectory, "src/main.cjs"),
    resolve(outputDirectory, "main.cjs"),
  );
  console.log("Built API: api/dist/main.js");
  console.log("Built application entry point: app/dist/main.cjs");

  if (process.platform === "win32") {
    // Craft Anything discovers packaged native programs in app/Build/.
    const executableDirectory = resolve(appDirectory, "Build");
    await mkdir(executableDirectory, { recursive: true });
    const supportDirectory = resolve(executableDirectory, "support");
    await mkdir(supportDirectory, { recursive: true });
    const statusExecutable = resolve(supportDirectory, "comerium-status.exe");
    const compiler = resolve(
      process.env.SystemRoot || "C:/Windows",
      "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
    );
    const statusBuild = spawnSync(
      compiler,
      [
        "/nologo",
        "/target:winexe",
        "/optimize+",
        "/reference:System.Drawing.dll",
        "/reference:System.Windows.Forms.dll",
        `/out:${statusExecutable}`,
        resolve(appDirectory, "src/StatusWindow.cs"),
      ],
      { stdio: "inherit", windowsHide: true },
    );
    if (statusBuild.error) throw statusBuild.error;
    if (statusBuild.status !== 0)
      throw new Error("The native API status window did not compile.");
    await mkdir(resolve(outputDirectory, "support"), { recursive: true });
    await copyFile(
      statusExecutable,
      resolve(outputDirectory, "support/comerium-status.exe"),
    );
    console.log("Built background API status window.");
    const temporaryDirectory = await mkdtemp(resolve(appDirectory, ".sea-"));
    try {
      const blob = resolve(temporaryDirectory, "application.blob");
      const config = resolve(temporaryDirectory, "sea-config.json");
      const executable = resolve(temporaryDirectory, "comerium-acesso.exe");
      await writeFile(
        config,
        JSON.stringify({
          main: resolve(appDirectory, "src/main.cjs"),
          output: blob,
          disableExperimentalSEAWarning: true,
          useSnapshot: false,
          useCodeCache: false,
        }),
      );
      runNode(["--experimental-sea-config", config], appDirectory);
      await copyFile(process.execPath, executable);
      await inject(executable, "NODE_SEA_BLOB", await readFile(blob), {
        sentinelFuse: "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
      });
      await copyFile(
        executable,
        resolve(executableDirectory, "comerium-acesso.exe"),
      );
      await rm(resolve(outputDirectory, "comerium-acesso.exe"), {
        force: true,
      });
      console.log("Built Windows program: app/Build/comerium-acesso.exe");
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }
  }
} catch (error) {
  console.error("Build failed:", error.message);
  console.error(
    "Install build dependencies with npm ci and API dependencies with npm run setup.",
  );
  process.exitCode = 1;
}
