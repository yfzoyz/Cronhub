// 备份与恢复：纯逻辑与 handler 测试，不跑真备份、不推真仓库。
// git/tar 的恢复 happy path 用本地临时仓库 + 真实 git/tar 跑（本机有 git/tar），
// 不连网、不碰线上站。
import { execFile, execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isValidTimezone } from "../src/server/schedule";
import {
  BACKUP_ZIP_RE,
  MAX_BACKUPS,
  buildBackupScriptContent,
  buildZipExtractSnippet,
  buildZipPackSnippet,
  dateInTimezone,
  ensureBackupSetup,
  handleBackupAdmin,
  isValidBackupBranch,
  isValidBackupTime,
  listBackups,
  listRepoBackups,
  nextBackupAt,
  parseBackupRepo,
  readBackupStatus,
  restoreBackup,
  runBackupIfDue,
  shellQuote,
  startBackup,
  syncBackupRepo,
  validateRestoreTarget,
  zipNameToIso,
  zonedTimeToUtc,
  _resetBackupLock,
  BACKUP_TOKEN_ENV,
  DEFAULT_BACKUP_TIME,
  KEY_BACKUP_ACCOUNT_ID,
  KEY_BACKUP_BRANCH,
  KEY_BACKUP_ENABLED,
  KEY_BACKUP_LAST_DATE,
  KEY_BACKUP_LAST_STATUS,
  KEY_BACKUP_REPO,
  KEY_BACKUP_TIME,
  type BackupDeps,
  type ExecFn,
  type SettingsStore,
} from "./backup";

function tmpHome(): string {
  return mkdtempSync(join(tmpdir(), "cronhub-backup-test-"));
}

function memStore(initial: Record<string, string> = {}): { store: SettingsStore; map: Map<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    store: {
      get: async (k: string) => map.get(k) ?? null,
      set: async (k: string, v: string) => {
        map.set(k, v);
      },
    },
    map,
  };
}

function makeDeps(home: string, extra: Partial<BackupDeps> = {}): BackupDeps {
  const appDir = join(home, "app");
  mkdirSync(appDir, { recursive: true });
  return {
    home,
    appDir,
    domain: "test.ct8.pl",
    configPath: join(appDir, "config.json"),
    checkpoint: async () => {},
    restart: () => {},
    resolveAccountToken: async () => "test-token",
    ...extra,
  };
}

const okExec: ExecFn = async () => ({ ok: true, output: "" });
const failExec: ExecFn = async () => ({ ok: false, output: "boom" });

describe("parseBackupRepo", () => {
  it("只接受 github.com 的 ssh/https 两种写法，归一化成 HTTPS", () => {
    expect(parseBackupRepo("git@github.com:octocat/backup-repo.git")).toEqual({
      httpsUrl: "https://github.com/octocat/backup-repo.git", shorthand: "octocat/backup-repo",
    });
    expect(parseBackupRepo("https://github.com/octocat/backup-repo.git")).toEqual({
      httpsUrl: "https://github.com/octocat/backup-repo.git", shorthand: "octocat/backup-repo",
    });
    expect(parseBackupRepo("https://github.com/octocat/backup-repo")).toBe(null);
    expect(parseBackupRepo("git@gitlab.com:octocat/x.git")).toBe(null);
    expect(parseBackupRepo("git@github.com:octocat/x.git; rm -rf /")).toBe(null);
    expect(parseBackupRepo("https://github.com/octocat/x.git\nmalicious")).toBe(null);
    expect(parseBackupRepo("")).toBe(null);
  });

  it("简写 账号/仓库：归一化成 HTTPS 地址", () => {
    expect(parseBackupRepo("octocat/hello-world")).toEqual({
      httpsUrl: "https://github.com/octocat/hello-world.git", shorthand: "octocat/hello-world",
    });
    // 前后空格容忍、末尾多余的 .git 去掉
    expect(parseBackupRepo("  octocat/my-repo  ")).toEqual({
      httpsUrl: "https://github.com/octocat/my-repo.git", shorthand: "octocat/my-repo",
    });
    expect(parseBackupRepo("octocat/my-repo.git")).toEqual({
      httpsUrl: "https://github.com/octocat/my-repo.git", shorthand: "octocat/my-repo",
    });
  });

  it("非法简写被拒", () => {
    expect(parseBackupRepo("/backup-repo")).toBe(null); // 空账号
    expect(parseBackupRepo("octocat/")).toBe(null); // 空仓库
    expect(parseBackupRepo("octocat/hello-world/extra")).toBe(null); // 多余斜杠
    expect(parseBackupRepo("octocat/my repo")).toBe(null); // 空格
    expect(parseBackupRepo("octocat/..")).toBe(null); // .. 段
    expect(parseBackupRepo("a..b/repo")).toBe(null); // 账号含 ..
    expect(parseBackupRepo("octocat/re..po")).toBe(null); // 仓库含 ..
    expect(parseBackupRepo("github.com/octocat/repo")).toBe(null); // 带主机头
    expect(parseBackupRepo("octocat")).toBe(null); // 只有一段
    expect(parseBackupRepo("git@github.com:octocat/repo")).toBe(null); // SSH 缺 .git 仍拒绝
  });
});

describe("时间与时区", () => {
  it("isValidBackupTime / isValidTimezone", () => {
    expect(isValidBackupTime("02:30")).toBe(true);
    expect(isValidBackupTime("2:30")).toBe(false);
    expect(isValidBackupTime("24:00")).toBe(false);
    expect(isValidBackupTime("23:60")).toBe(false);
    expect(isValidTimezone("Asia/Shanghai")).toBe(true);
    expect(isValidTimezone("No/Such")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
  });

  it("Asia/Shanghai 下的日期与时刻换算（UTC+8，无夏令时）", () => {
    // 2026-12-07 02:00 CST = 2026-12-06 18:00 UTC
    expect(dateInTimezone(Date.UTC(2026, 11, 6, 18, 0, 0), "Asia/Shanghai")).toBe("2026-12-07");
    expect(zonedTimeToUtc("2026-12-07", "02:30", "Asia/Shanghai")).toBe(Date.UTC(2026, 11, 6, 18, 30));
    // 01:00 CST 当天 02:30 未到 → 今天；08:00 CST 当天已过 → 明天
    expect(nextBackupAt(Date.UTC(2026, 11, 6, 17, 0, 0), "02:30", "Asia/Shanghai")).toBe(
      Date.UTC(2026, 11, 6, 18, 30),
    );
    expect(nextBackupAt(Date.UTC(2026, 11, 7, 0, 0, 0), "02:30", "Asia/Shanghai")).toBe(
      Date.UTC(2026, 11, 7, 18, 30),
    );
  });
});

describe("北京时间命名", () => {
  it("zipNameToIso 用 Asia/Shanghai", () => {
    // 2026-08-17 20:31:26 UTC = 2026-08-18 04:31:26 北京时间（用户给的例子）
    expect(zipNameToIso("Cronhub-2026-08-18-04-31-26.zip")).toBe("2026-08-18T04:31:26+08:00");
    expect(zipNameToIso("Cronhub-2026-08-18-04-31-26.tar.gz")).toBe(null);
    expect(zipNameToIso("cronhub.db")).toBe(null);
    expect(BACKUP_ZIP_RE.test("Cronhub-2026-08-18-04-31-26.zip")).toBe(true);
    expect(BACKUP_ZIP_RE.test("Cronhub-2026-08-18-04-31-26.zip/evil")).toBe(false);
    expect(BACKUP_ZIP_RE.test("../Cronhub-2026-08-18-04-31-26.zip")).toBe(false);
    expect(MAX_BACKUPS).toBe(5);
  });
});

describe("buildBackupScriptContent", () => {
  it("模板：zip 格式、北京时间命名与提交、保留最新 5 个、删旧格式散文件、写仓库 README", () => {
    const s = buildBackupScriptContent({
      appDir: "/home/u/domains/x/public_nodejs",
      backupDir: "/home/u/cronhub-backup-repo",
      backupRepo: "https://github.com/o/r.git",
    });
    expect(s).toContain("git clone https://github.com/o/r.git");
    expect(s).toContain("git remote set-url origin https://github.com/o/r.git");
    expect(s).toContain("wal_checkpoint(TRUNCATE)");
    // 时间只取一次：文件名与 README 里的时间是同一时刻
    expect(s).toContain("TS=$(TZ=Asia/Shanghai date +%Y-%m-%d-%H-%M-%S)");
    expect(s).toContain('NAME="Cronhub-$TS.zip"');
    expect(s).toContain("TZ=Asia/Shanghai date +%Y-%m-%dT%H:%M:%S+08:00");
    expect(s).toContain("zip -j");
    expect(s).toContain("python3 -");
    expect(s).toContain("zipfile");
    expect(s).toContain("head -n $((COUNT - 5))");
    expect(s).toContain("rm -f cronhub.db config.json");
    expect(s).toContain("git push");
    expect(s).toContain("credential.helper");
    expect(s).not.toContain("GIT_SSH_COMMAND");
    expect(s).toContain("BACKUP_SIZE_WARNING");
    // 仓库 README：四行，文件名/北京时间/真实大小，写在 git add 之前；
    // 每行末尾两个空格（Markdown 硬换行）；大小用 wc -c 精确字节数，不用 du（du 量磁盘块占用）
    expect(s).toContain('} > README.md');
    expect(s).toContain('"Cronhub 备份"');
    expect(s).toContain('"最新备份: $NAME"');
    expect(s).toContain('"备份时间: $SHOW_DATE $SHOW_TIME"');
    expect(s).toContain('"文件大小: $SIZE"');
    expect(s).toContain("printf '%s  \n'");
    expect(s).toContain("BYTES=$(wc -c < \"$NAME\" | tr -d ' ')");
    expect(s).toContain('SIZE="$((BYTES / 1024))K"');
    expect(s).not.toContain("du -h");
    expect(s.indexOf("} > README.md")).toBeLessThan(s.indexOf("git add -A"));
    expect(s).not.toContain('cp "$APPDIR/cronhub.db"');
    expect(s).not.toContain("date -u");
    expect(s).not.toContain("BACKUP_TOKEN");
  });
});

describe("buildZipPackSnippet / buildZipExtractSnippet（stubbed PATH 覆盖 fallback）", () => {
  function stubBin(tools: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), "cronhub-stubbin-"));
    for (const [name, target] of Object.entries(tools)) symlinkSync(target, join(dir, name));
    return dir;
  }

  function runBash(snippet: string, binDir: string): Promise<{ ok: boolean; output: string }> {
    return new Promise((resolve) => {
      // bash 用绝对路径：env 的 PATH 是受控的桩目录，execFile 会拿它解析 "bash" 而找不到
      execFile("/bin/bash", ["-c", snippet], { env: { ...process.env, PATH: binDir } }, (err, stdout, stderr) => {
        resolve({ ok: !err, output: `${stdout}\n${stderr}`.trim() });
      });
    });
  }

  function zipNames(zipPath: string): string[] {
    return execFileSync(
      "python3",
      ["-c", "import sys,zipfile;print('\\n'.join(sorted(zipfile.ZipFile(sys.argv[1]).namelist())))", zipPath],
      { encoding: "utf8" },
    )
      .trim()
      .split("\n");
  }

  it("有 zip 时用 zip -j，文件在 zip 根目录", async () => {
    const home = tmpHome();
    const db = join(home, "cronhub.db");
    const cfg = join(home, "config.json");
    writeFileSync(db, "db-bytes");
    writeFileSync(cfg, "{}");
    const zip = join(home, "out.zip");
    const bin = stubBin({ zip: "/usr/bin/zip" });
    const r = await runBash(buildZipPackSnippet(shellQuote(db), shellQuote(cfg), shellQuote(zip)), bin);
    expect(r.ok).toBe(true);
    expect(zipNames(zip)).toEqual(["config.json", "cronhub.db"]);
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  it("没有 zip 时走 python3 zipfile", async () => {
    const home = tmpHome();
    const db = join(home, "cronhub.db");
    const cfg = join(home, "config.json");
    writeFileSync(db, "db-bytes");
    writeFileSync(cfg, "{}");
    const zip = join(home, "out.zip");
    const bin = stubBin({ python3: "/usr/bin/python3" });
    const r = await runBash(buildZipPackSnippet(shellQuote(db), shellQuote(cfg), shellQuote(zip)), bin);
    expect(r.ok).toBe(true);
    expect(zipNames(zip)).toEqual(["config.json", "cronhub.db"]);
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  it("既没有 zip 也没有 python3 时明确失败", async () => {
    const home = tmpHome();
    const bin = mkdtempSync(join(tmpdir(), "cronhub-emptybin-"));
    const r = await runBash(
      buildZipPackSnippet(shellQuote(join(home, "cronhub.db")), shellQuote(join(home, "config.json")), shellQuote(join(home, "out.zip"))),
      bin,
    );
    expect(r.ok).toBe(false);
    expect(r.output).toContain("既没有 zip 也没有 python3");
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  it("解压：有 unzip 用 unzip，没有走 python3，都没有失败", async () => {
    const home = tmpHome();
    const zip = join(home, "in.zip");
    execFileSync("python3", ["-c", "import zipfile;z=zipfile.ZipFile('in.zip','w');z.writestr('cronhub.db','x');z.writestr('config.json','y')"], { cwd: home });
    const dest1 = join(home, "d1");
    mkdirSync(dest1);
    const binUnzip = stubBin({ unzip: "/usr/bin/unzip" });
    expect((await runBash(buildZipExtractSnippet(shellQuote(zip), shellQuote(dest1)), binUnzip)).ok).toBe(true);
    expect(readFileSync(join(dest1, "cronhub.db"), "utf8")).toBe("x");
    const dest2 = join(home, "d2");
    mkdirSync(dest2);
    const binPy = stubBin({ python3: "/usr/bin/python3" });
    expect((await runBash(buildZipExtractSnippet(shellQuote(zip), shellQuote(dest2)), binPy)).ok).toBe(true);
    expect(readFileSync(join(dest2, "config.json"), "utf8")).toBe("y");
    const dest3 = join(home, "d3");
    mkdirSync(dest3);
    const binEmpty = mkdtempSync(join(tmpdir(), "cronhub-emptybin-"));
    const r = await runBash(buildZipExtractSnippet(shellQuote(zip), shellQuote(dest3)), binEmpty);
    expect(r.ok).toBe(false);
    expect(r.output).toContain("既没有 unzip 也没有 python3");
    rmSync(home, { recursive: true, force: true });
    rmSync(binUnzip, { recursive: true, force: true });
    rmSync(binPy, { recursive: true, force: true });
    rmSync(binEmpty, { recursive: true, force: true });
  });
});

/** 与 backup.sh 模板里的大小格式化同款规则：精确字节数按最大单位取整 */
function formatBackupSize(bytes: number): string {
  if (bytes >= 1073741824) return `${Math.floor(bytes / 1073741824)}G`;
  if (bytes >= 1048576) return `${Math.floor(bytes / 1048576)}M`;
  if (bytes >= 1024) return `${Math.floor(bytes / 1024)}K`;
  return `${bytes}B`;
}

/** README 四行断言：每行末尾两个空格（Markdown 硬换行），内容与真实 zip 一致 */
function expectReadme(raw: string, zipName: string, zipBytes: number): void {
  const lines = raw.split("\n");
  expect(lines).toHaveLength(5);
  expect(lines[4]).toBe("");
  for (const line of lines.slice(0, 4)) expect(line.endsWith("  ")).toBe(true);
  const body = lines.slice(0, 4).map((l) => l.slice(0, -2));
  expect(body[0]).toBe("Cronhub 备份");
  expect(body[1]).toBe(`最新备份: ${zipName}`);
  const stamp = zipName.replace("Cronhub-", "").replace(".zip", "");
  const [y, mo, d, h, mi, se] = stamp.split("-");
  expect(body[2]).toBe(`备份时间: ${y}-${mo}-${d} ${h}:${mi}:${se}`);
  expect(body[3]).toBe(`文件大小: ${formatBackupSize(zipBytes)}`);
}

describe("生成的 backup.sh 端到端（桩 git/node，真 zip）", () => {
  it("生成 zip、只留最新 5 个、删旧格式散文件", async () => {
    const home = tmpHome();
    const appDir = join(home, "app");
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "cronhub.db"), "db");
    writeFileSync(join(appDir, "config.json"), "{}");
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    for (let i = 1; i <= 6; i++) {
      writeFileSync(join(repoDir, `Cronhub-2026-08-1${i}-04-31-26.zip`), "old-zip");
    }
    writeFileSync(join(repoDir, "cronhub.db"), "old");
    writeFileSync(join(repoDir, "config.json"), "{}");
    const bin = mkdtempSync(join(tmpdir(), "cronhub-e2e-bin-"));
    writeFileSync(join(bin, "git"), "#!/bin/bash\nif [ \"$1\" = \"clone\" ]; then mkdir -p \"$3/.git\"; fi\nexit 0\n");
    writeFileSync(join(bin, "node"), "#!/bin/bash\nexit 0\n");
    chmodSync(join(bin, "git"), 0o755);
    chmodSync(join(bin, "node"), 0o755);
    const scriptPath = join(home, "backup.sh");
    writeFileSync(
      scriptPath,
      buildBackupScriptContent({ appDir, backupDir: repoDir, backupRepo: "https://github.com/o/r.git" }),
    );
    chmodSync(scriptPath, 0o755);
    await new Promise<void>((resolve, reject) => {
      execFile("bash", [scriptPath], { env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: home, CRONHUB_BACKUP_GITHUB_TOKEN: "test-token" }, cwd: home }, (err, stdout, stderr) => {
        if (err) reject(new Error(`${stderr}\n${stdout}`));
        else resolve();
      });
    });
    const names = readdirSync(repoDir).filter((n) => n.endsWith(".zip")).sort();
    expect(names).toHaveLength(5);
    expect(names[names.length - 1]).toMatch(/^Cronhub-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/);
    expect(existsSync(join(repoDir, "cronhub.db"))).toBe(false);
    expect(existsSync(join(repoDir, "config.json"))).toBe(false);
    // 仓库 README 与 zip 同一次生成：四行硬换行，大小与真实 zip 文件一致
    const newest = join(repoDir, names[names.length - 1]);
    expectReadme(readFileSync(join(repoDir, "README.md"), "utf8"), names[names.length - 1], statSync(newest).size);
    const content = execFileSync(
      "python3",
      ["-c", "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print('\\n'.join(sorted(z.namelist())));print(z.read('cronhub.db').decode())", newest],
      { encoding: "utf8" },
    );
    expect(content).toContain("cronhub.db");
    expect(content).toContain("config.json");
    expect(content).toContain("db");
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });
});

describe("ensureBackupSetup", () => {
  it("写 backup.sh、补 BACKUP_TOKEN、记仓库地址；非法地址拒绝", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    writeFileSync(deps.configPath, JSON.stringify({ SCHEDULER_MODE: "interval" }));
    const { store, map } = memStore();
    await ensureBackupSetup("git@github.com:octocat/backup-repo.git", store, {
      home,
      appDir: deps.appDir,
      configPath: deps.configPath,
      resolveAccountToken: deps.resolveAccountToken,
    }, undefined, 1);
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("https://github.com/octocat/backup-repo.git");
    expect(script).toContain(deps.appDir);
    expect(statSync(join(home, "backup.sh")).mode & 0o777).toBe(0o755);
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.SCHEDULER_MODE).toBe("interval");
    expect(typeof cfg.BACKUP_TOKEN).toBe("string");
    expect(cfg.BACKUP_TOKEN.length).toBeGreaterThanOrEqual(32);
    expect(cfg.BACKUP_REPO).toBe("https://github.com/octocat/backup-repo.git");
    expect(map.get("backup_repo")).toBe("https://github.com/octocat/backup-repo.git");
    await expect(
      ensureBackupSetup("https://example.com/x.git", store, { home, appDir: deps.appDir, configPath: deps.configPath, resolveAccountToken: deps.resolveAccountToken }, undefined, 1),
    ).rejects.toThrow();
    // 未选账号（0）拒绝
    await expect(
      ensureBackupSetup("o/r", store, { home, appDir: deps.appDir, configPath: deps.configPath, resolveAccountToken: deps.resolveAccountToken }, undefined, 0),
    ).rejects.toThrow(/请选择 GitHub 账号/);
    rmSync(home, { recursive: true, force: true });
  });

  it("已有 BACKUP_TOKEN 时不轮换", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    writeFileSync(deps.configPath, JSON.stringify({ BACKUP_TOKEN: "existing-token-value-0123456789" }));
    const { store } = memStore();
    await ensureBackupSetup("https://github.com/o/r.git", store, {
      home,
      appDir: deps.appDir,
      configPath: deps.configPath,
      resolveAccountToken: deps.resolveAccountToken,
    }, undefined, 1);
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_TOKEN).toBe("existing-token-value-0123456789");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("runBackupIfDue / startBackup", () => {
  it("未启用、未配置、未到点都不跑", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    const { store } = memStore({ [KEY_BACKUP_ENABLED]: "0" });
    expect(await runBackupIfDue(store, deps, Date.UTC(2026, 11, 6, 19, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "disabled" }),
    );
    const { store: s2 } = memStore({ [KEY_BACKUP_ENABLED]: "1" });
    expect(await runBackupIfDue(s2, deps, Date.UTC(2026, 11, 6, 19, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "not-configured" }),
    );
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    expect(await runBackupIfDue(s2, deps, Date.UTC(2026, 11, 6, 17, 0))).toEqual(
      expect.objectContaining({ ran: false, reason: "not-due" }),
    );
    rmSync(home, { recursive: true, force: true });
  });

  it("到点跑一次，当天不再跑；手动备份不占名额", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const exec = vi.fn<ExecFn>(async () => ({ ok: true, output: "" }));
    const deps = makeDeps(home, { exec });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    // 2026-12-07 03:00 CST：02:30 已过
    const now = Date.UTC(2026, 11, 6, 19, 0, 0);
    const { store, map } = memStore({ [KEY_BACKUP_ENABLED]: "1", [KEY_BACKUP_TIME]: "02:30", [KEY_BACKUP_ACCOUNT_ID]: "1" });
    expect(await runBackupIfDue(store, deps, now)).toEqual(expect.objectContaining({ ran: true }));
    await new Promise((r) => setTimeout(r, 50));
    expect(exec).toHaveBeenCalledTimes(1);
    expect(map.get(KEY_BACKUP_LAST_DATE)).toBe("2026-12-07");
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("success");
    expect(await runBackupIfDue(store, deps, now + 60_000)).toEqual(
      expect.objectContaining({ ran: false, reason: "already-done" }),
    );
    // 手动备份：跑，但不改 last_date
    map.delete(KEY_BACKUP_LAST_DATE);
    await startBackup(store, deps, { daily: false, now });
    expect(exec).toHaveBeenCalledTimes(2);
    expect(map.has(KEY_BACKUP_LAST_DATE)).toBe(false);
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("success");
    rmSync(home, { recursive: true, force: true });
  });

  it("失败只通知一次、不抛错；进行中再次启动被拒绝", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const notify = vi.fn(async () => {});
    const deps = makeDeps(home, { exec: failExec, notifyFailure: notify });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    const { store, map } = memStore({ [KEY_BACKUP_ENABLED]: "1", [KEY_BACKUP_ACCOUNT_ID]: "1" });
    const r = await startBackup(store, deps, { daily: true, now: Date.UTC(2026, 11, 6, 19, 0) });
    expect(r.ok).toBe(false);
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("failed");
    expect(map.get("backup_last_error")).toContain("boom");
    expect(notify).toHaveBeenCalledTimes(1);
    // 进行中互斥：先占锁再调 startBackup
    const { tryAcquireBackupLock, releaseBackupLock } = await import("./backup");
    expect(tryAcquireBackupLock()).toBe(true);
    expect((await startBackup(store, deps, { daily: false })).ok).toBe(false);
    releaseBackupLock();
    rmSync(home, { recursive: true, force: true });
  });

  it("readBackupStatus：下次备份按今天/明天算", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\n");
    const { store } = memStore({ [KEY_BACKUP_ENABLED]: "1", [KEY_BACKUP_TIME]: DEFAULT_BACKUP_TIME });
    const st = await readBackupStatus(store, deps);
    expect(st.configured).toBe(true);
    expect(st.enabled).toBe(true);
    expect(st.time).toBe("02:30");
    expect(st.timezone).toBe("Asia/Shanghai");
    expect(typeof st.nextRunAt).toBe("number");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("ensureCurrentBackupScript（自迁移）", () => {
  it("配了仓库就按当前模板重写旧 backup.sh；没配就不动", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    writeFileSync(join(home, "backup.sh"), "#!/bin/bash\necho old-format\n");
    const { store } = memStore({ backup_repo: "git@github.com:o/r.git", [KEY_BACKUP_ACCOUNT_ID]: "1" });
    await startBackup(store, deps, { daily: false, now: Date.now() });
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("Cronhub-$TS.zip");
    expect(script).not.toContain("echo old-format");
    const home2 = tmpHome();
    const deps2 = makeDeps(home2, { exec: okExec });
    writeFileSync(join(home2, "backup.sh"), "#!/bin/bash\necho untouched\n");
    const { store: s2 } = memStore();
    await startBackup(s2, deps2, { daily: false, now: Date.now() });
    expect(readFileSync(join(home2, "backup.sh"), "utf8")).toContain("echo untouched");
    rmSync(home, { recursive: true, force: true });
    rmSync(home2, { recursive: true, force: true });
  });

  it("settings/config 都没配仓库时，从旧 backup.sh 里提取仓库地址再迁移", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    // 旧站点的 backup.sh：仓库地址只嵌在脚本里（22:20/22:22 当时的情形，
    // 旧站 config 里没有 BACKUP_REPO，settings 里也没有 backup_repo）
    writeFileSync(
      join(home, "backup.sh"),
      '#!/bin/bash\ngit clone git@github.com:o/r.git "$BK"\necho old-format\n',
    );
    const { store, map } = memStore({ [KEY_BACKUP_ACCOUNT_ID]: "1" });
    await startBackup(store, deps, { daily: false, now: Date.now() });
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("Cronhub-$TS.zip");
    expect(script).not.toContain("echo old-format");
    // 提取到的地址记到 settings 与 config（归一化 HTTPS），面板能显示仓库地址
    expect(map.get("backup_repo")).toBe("https://github.com/o/r.git");
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_REPO).toBe("https://github.com/o/r.git");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("listBackups", () => {
  it("列出 zip（倒序、最多 5 个）+ tar 包；散文件不再列为备份", async () => {
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    for (const n of [
      "Cronhub-2026-12-01-02-30-00.zip",
      "Cronhub-2026-12-07-02-30-00.zip",
      "Cronhub-2026-12-03-02-30-00.zip",
      "not-a-backup.zip",
      "Cronhub-2026-12-05-02-30-00.zip",
      "Cronhub-2026-12-02-02-30-00.zip",
      "Cronhub-2026-12-04-02-30-00.zip",
      "Cronhub-2026-12-06-02-30-00.zip",
    ]) {
      writeFileSync(join(repoDir, n), "z");
    }
    // 旧格式散文件还在树里也不再列出（备份脚本仍会在下次备份时删掉它们）
    writeFileSync(join(repoDir, "cronhub.db"), "old");
    writeFileSync(join(repoDir, "config.json"), "{}");
    writeFileSync(join(home, "example.ct8.pl-backup-20261207-120000.tar.gz"), "fake-tar");
    const { zips, tars } = await listBackups(deps);
    expect(zips).toHaveLength(5);
    expect(zips[0].name).toBe("Cronhub-2026-12-07-02-30-00.zip");
    expect(zips[0].date).toBe("2026-12-07T02:30:00+08:00");
    expect(zips.map((z) => z.name)).not.toContain("not-a-backup.zip");
    expect(tars).toHaveLength(1);
    rmSync(home, { recursive: true, force: true });
  });

  it("listRepoBackups：空目录返回空列表", () => {
    const home = tmpHome();
    expect(listRepoBackups(join(home, "no-such-dir"))).toEqual({ zips: [] });
    rmSync(home, { recursive: true, force: true });
  });
});

describe("restoreBackup", () => {
  function git(cwd: string, ...args: string[]) {
    execFileSync("git", args, { cwd, stdio: "ignore", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  }

  it("非法目标全部拒绝", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    await expect(restoreBackup(store, deps, { file: "xyz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { file: "../Cronhub-2026-12-07-02-30-00.zip" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { file: "/tmp/Cronhub-2026-12-07-02-30-00.zip" })).rejects.toThrow();
    await expect(
      restoreBackup(store, deps, { file: "Cronhub-2026-12-07-02-30-00.zip", tar: "x-backup-20261207-120000.tar.gz" }),
    ).rejects.toThrow();
    await expect(restoreBackup(store, deps, {})).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "../evil.tar.gz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "/tmp/x-backup-20261207-120000.tar.gz" })).rejects.toThrow();
    await expect(restoreBackup(store, deps, { tar: "x-backup-20261207-120000.tar.gz" })).rejects.toThrow(/不存在/);
    await expect(restoreBackup(store, deps, { legacy: true } as never)).rejects.toThrow();
    await expect(restoreBackup(store, deps, { file: "legacy" })).rejects.toThrow();
    expect(() => validateRestoreTarget({ file: "Cronhub-2026-12-07-02-30-00.zip" })).not.toThrow();
    rmSync(home, { recursive: true, force: true });
  });

  it("从备份仓库 zip 恢复：回滚包、覆盖、删 WAL、重启", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    // 当前数据
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), JSON.stringify({ ADMIN_PASSWORD: "old" }));
    writeFileSync(join(deps.appDir, "cronhub.db-wal"), "wal");
    // 备份仓库：真实 git 仓库 + 已提交的 zip
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, "init", "-q");
    execFileSync(
      "python3",
      ["-c", "import zipfile;z=zipfile.ZipFile('Cronhub-2026-12-07-02-30-00.zip','w');z.writestr('cronhub.db','new-db');z.writestr('config.json','{\"ADMIN_PASSWORD\":\"new\"}')"],
      { cwd: repoDir },
    );
    git(repoDir, "add", "-A");
    git(repoDir, "commit", "-qm", "backup 2026-12-07T02:30:00+08:00");
    const restarted: string[] = [];
    const r = await restoreBackup(store, { ...deps, restart: (d) => restarted.push(d) }, { file: "Cronhub-2026-12-07-02-30-00.zip" });
    expect(r.restoring).toBe(true);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("new-db");
    expect(readFileSync(join(deps.appDir, "config.json"), "utf8")).toContain("new");
    expect(existsSync(join(deps.appDir, "cronhub.db-wal"))).toBe(false);
    expect(restarted).toEqual(["test.ct8.pl"]);
    expect(existsSync(r.preRestore)).toBe(true);
    // 回滚包里有旧数据
    const list = execFileSync("tar", ["-tzf", r.preRestore], { encoding: "utf8" });
    expect(list).toContain("cronhub.db");
    expect(list).toContain("config.json");
    // config 权限 600
    expect(statSync(join(deps.appDir, "config.json")).mode & 0o777).toBe(0o600);
    rmSync(home, { recursive: true, force: true });
  });

  it("zip 里缺文件时拒绝且不覆盖", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), "{}");
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    git(repoDir, "init", "-q");
    execFileSync(
      "python3",
      ["-c", "import zipfile;z=zipfile.ZipFile('Cronhub-2026-12-07-02-30-00.zip','w');z.writestr('cronhub.db','new-db')"],
      { cwd: repoDir },
    );
    git(repoDir, "add", "-A");
    git(repoDir, "commit", "-qm", "backup 2026-12-07T02:30:00+08:00");
    await expect(
      restoreBackup(store, deps, { file: "Cronhub-2026-12-07-02-30-00.zip" }),
    ).rejects.toThrow(/config\.json/);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("old-db");
    rmSync(home, { recursive: true, force: true });
  });

  it("从卸载 tar 包恢复（<域名>/public_nodejs/ 结构）", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), "{}");
    const src = join(home, "src");
    mkdirSync(join(src, "example.ct8.pl", "public_nodejs"), { recursive: true });
    writeFileSync(join(src, "example.ct8.pl", "public_nodejs", "cronhub.db"), "tar-db");
    writeFileSync(join(src, "example.ct8.pl", "public_nodejs", "config.json"), JSON.stringify({ ADMIN_PASSWORD: "tar" }));
    execFileSync("tar", ["-czf", join(home, "example.ct8.pl-backup-20261207-120000.tar.gz"), "-C", src, "example.ct8.pl"], { stdio: "ignore" });
    const restarted: string[] = [];
    const r = await restoreBackup(store, { ...deps, restart: (d) => restarted.push(d) }, { tar: "example.ct8.pl-backup-20261207-120000.tar.gz" });
    expect(r.restoring).toBe(true);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("tar-db");
    expect(restarted).toEqual(["test.ct8.pl"]);
    rmSync(home, { recursive: true, force: true });
  });

  it("备份包里缺文件时拒绝且不覆盖", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store } = memStore();
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    const src = join(home, "src");
    mkdirSync(join(src, "x"), { recursive: true });
    writeFileSync(join(src, "x", "cronhub.db"), "tar-db");
    execFileSync("tar", ["-czf", join(home, "x-backup-20261207-120000.tar.gz"), "-C", src, "x"], { stdio: "ignore" });
    await expect(
      restoreBackup(store, deps, { tar: "x-backup-20261207-120000.tar.gz" }),
    ).rejects.toThrow(/config\.json/);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("old-db");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("isValidBackupBranch", () => {
  it("空 = 默认分支；合法分支名通过", () => {
    expect(isValidBackupBranch("")).toBe(true);
    expect(isValidBackupBranch("ct8")).toBe(true);
    expect(isValidBackupBranch("backup/ct8")).toBe(true);
    expect(isValidBackupBranch("v1.0.0")).toBe(true);
    expect(isValidBackupBranch("a-b_c.d/e")).toBe(true);
  });

  it("非法分支名拒绝", () => {
    expect(isValidBackupBranch("/ct8")).toBe(false);
    expect(isValidBackupBranch("ct8/")).toBe(false);
    expect(isValidBackupBranch("../evil")).toBe(false);
    expect(isValidBackupBranch("a..b")).toBe(false);
    expect(isValidBackupBranch("a//b")).toBe(false);
    expect(isValidBackupBranch("a b")).toBe(false);
    expect(isValidBackupBranch("a;b")).toBe(false);
    expect(isValidBackupBranch("a$b")).toBe(false);
    expect(isValidBackupBranch("-x")).toBe(false);
    expect(isValidBackupBranch(".x")).toBe(false);
    expect(isValidBackupBranch("a.lock")).toBe(false);
    expect(isValidBackupBranch("a".repeat(101))).toBe(false);
  });
});

describe("buildBackupScriptContent（分支）", () => {
  it("填分支：clone -b，分支不存在时新建，push 带 -u", () => {
    const s = buildBackupScriptContent({
      appDir: "/home/u/app",
      backupDir: "/home/u/repo",
      backupRepo: "https://github.com/o/r.git",
      branch: "ct8",
    });
    expect(s).toContain("BRANCH='ct8'");
    expect(s).toContain('git clone -b "$BRANCH" https://github.com/o/r.git');
    expect(s).toContain('git checkout -b "$BRANCH"');
    expect(s).toContain('git fetch origin');
    expect(s).toContain('git pull --ff-only origin "$BRANCH"');
    expect(s).toContain('git push -u origin "$BRANCH"');
    // zip 逻辑不变
    expect(s).toContain("Cronhub-$TS.zip");
    expect(s).toContain("head -n $((COUNT - 5))");
    expect(s).toContain("rm -f cronhub.db config.json");
  });

  it("不填分支：模板与之前一致", () => {
    const s = buildBackupScriptContent({
      appDir: "/a",
      backupDir: "/b",
      backupRepo: "https://github.com/o/r.git",
    });
    expect(s).toContain("git clone https://github.com/o/r.git");
    expect(s).toContain("git pull --ff-only");
    expect(s).toContain("git push\n");
    expect(s).not.toContain("BRANCH=");
    expect(s).not.toContain("git push -u");
    expect(s).not.toContain("clone -b");
  });

  it("非法分支名建模板时直接抛错", () => {
    expect(() =>
      buildBackupScriptContent({ appDir: "/a", backupDir: "/b", backupRepo: "https://github.com/o/r.git", branch: "../x" }),
    ).toThrow(/分支/);
  });
});

describe("生成的 backup.sh（分支模式）端到端（桩 git，真 zip）", () => {
  function stubGitForBranch(bin: string): void {
    // clone -b 失败（分支在远端不存在）→ 走 fallback；其余 git 命令成功
    writeFileSync(
      join(bin, "git"),
      `#!/bin/bash
if [ "$1" = "clone" ]; then
  if [ "$2" = "-b" ]; then exit 1; fi
  mkdir -p "$3/.git"
  exit 0
fi
exit 0
`,
    );
    chmodSync(join(bin, "git"), 0o755);
    writeFileSync(join(bin, "node"), "#!/bin/bash\nexit 0\n");
    chmodSync(join(bin, "node"), 0o755);
  }

  async function runScript(scriptPath: string, home: string, bin: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      execFile(
        "bash",
        [scriptPath],
        { env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: home, CRONHUB_BACKUP_GITHUB_TOKEN: "test-token" }, cwd: home },
        (err, stdout, stderr) => {
          if (err) reject(new Error(`${stderr}\n${stdout}`));
          else resolve();
        },
      );
    });
  }

  it("分支不存在：fallback 建分支、生成 zip、只留最新 5 个、删旧格式散文件", async () => {
    const home = tmpHome();
    const appDir = join(home, "app");
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "cronhub.db"), "db");
    writeFileSync(join(appDir, "config.json"), "{}");
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    for (let i = 1; i <= 6; i++) {
      writeFileSync(join(repoDir, `Cronhub-2026-08-1${i}-04-31-26.zip`), "old-zip");
    }
    writeFileSync(join(repoDir, "cronhub.db"), "old");
    writeFileSync(join(repoDir, "config.json"), "{}");
    const bin = mkdtempSync(join(tmpdir(), "cronhub-branch-bin-"));
    stubGitForBranch(bin);
    const scriptPath = join(home, "backup.sh");
    writeFileSync(
      scriptPath,
      buildBackupScriptContent({ appDir, backupDir: repoDir, backupRepo: "https://github.com/o/r.git", branch: "ct8" }),
    );
    chmodSync(scriptPath, 0o755);
    await runScript(scriptPath, home, bin);
    const names = readdirSync(repoDir).filter((n) => n.endsWith(".zip")).sort();
    expect(names).toHaveLength(5);
    expect(names[names.length - 1]).toMatch(/^Cronhub-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/);
    expect(existsSync(join(repoDir, "cronhub.db"))).toBe(false);
    expect(existsSync(join(repoDir, "config.json"))).toBe(false);
    // 分支备份也同步写 README（文件在工作树里，自然按分支走）：四行硬换行，大小与真实 zip 一致
    const newest = join(repoDir, names[names.length - 1]);
    expectReadme(readFileSync(join(repoDir, "README.md"), "utf8"), names[names.length - 1], statSync(newest).size);
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  it("已有克隆目录：切分支后备份", async () => {
    const home = tmpHome();
    const appDir = join(home, "app");
    mkdirSync(appDir, { recursive: true });
    writeFileSync(join(appDir, "cronhub.db"), "db");
    writeFileSync(join(appDir, "config.json"), "{}");
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    writeFileSync(join(repoDir, "Cronhub-2026-08-11-04-31-26.zip"), "old-zip");
    const bin = mkdtempSync(join(tmpdir(), "cronhub-branch-bin-"));
    stubGitForBranch(bin);
    const scriptPath = join(home, "backup.sh");
    writeFileSync(
      scriptPath,
      buildBackupScriptContent({ appDir, backupDir: repoDir, backupRepo: "https://github.com/o/r.git", branch: "backup/ct8" }),
    );
    chmodSync(scriptPath, 0o755);
    await runScript(scriptPath, home, bin);
    const names = readdirSync(repoDir).filter((n) => n.endsWith(".zip")).sort();
    expect(names).toHaveLength(2);
    expect(names[1]).toMatch(/^Cronhub-\d{4}-\d{2}-\d{2}-\d{2}-\d{2}-\d{2}\.zip$/);
    rmSync(home, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });
});

describe("syncBackupRepo（分支）", () => {
  function recordingExec(failOn?: (args: string[]) => boolean): { exec: ExecFn; calls: string[][] } {
    const calls: string[][] = [];
    const exec: ExecFn = async (_file, args) => {
      calls.push([...args]);
      if (failOn?.(args)) return { ok: false, output: "stub-fail" };
      return { ok: true, output: "" };
    };
    return { exec, calls };
  }

  it("无分支：clone / pull --ff-only，远程为 HTTPS", async () => {
    const home = tmpHome();
    const { exec, calls } = recordingExec();
    const dir = join(home, "cronhub-backup-repo");
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" });
    expect(calls).toEqual([["clone", "https://github.com/o/r.git", dir]]);
    mkdirSync(join(dir, ".git"), { recursive: true });
    calls.length = 0;
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" });
    expect(calls).toEqual([
      ["-C", dir, "remote", "set-url", "origin", "https://github.com/o/r.git"],
      ["-C", dir, "pull", "--ff-only"],
    ]);
    rmSync(home, { recursive: true, force: true });
  });

  it("分支已存在：clone -b", async () => {
    const home = tmpHome();
    const { exec, calls } = recordingExec();
    const dir = join(home, "cronhub-backup-repo");
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" }, "ct8");
    expect(calls).toEqual([["clone", "-b", "ct8", "https://github.com/o/r.git", dir]]);
    rmSync(home, { recursive: true, force: true });
  });

  it("分支不存在：clone -b 失败 → clone 默认分支 → checkout -b", async () => {
    const home = tmpHome();
    const { exec, calls } = recordingExec((args) => args[0] === "clone" && args.includes("-b"));
    const dir = join(home, "cronhub-backup-repo");
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" }, "ct8");
    expect(calls).toEqual([
      ["clone", "-b", "ct8", "https://github.com/o/r.git", dir],
      ["clone", "https://github.com/o/r.git", dir],
      ["-C", dir, "checkout", "-b", "ct8"],
    ]);
    rmSync(home, { recursive: true, force: true });
  });

  it("已有克隆目录：fetch → checkout → pull --ff-only origin <分支>", async () => {
    const home = tmpHome();
    const { exec, calls } = recordingExec();
    const dir = join(home, "cronhub-backup-repo");
    mkdirSync(join(dir, ".git"), { recursive: true });
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" }, "ct8");
    expect(calls).toEqual([
      ["-C", dir, "remote", "set-url", "origin", "https://github.com/o/r.git"],
      ["-C", dir, "fetch", "origin"],
      ["-C", dir, "checkout", "ct8"],
      ["-C", dir, "pull", "--ff-only", "origin", "ct8"],
    ]);
    rmSync(home, { recursive: true, force: true });
  });

  it("已有克隆目录且 checkout 失败：checkout -b 新建，不拉取", async () => {
    const home = tmpHome();
    const { exec, calls } = recordingExec(
      (args) => args[0] === "-C" && args[2] === "checkout" && args[3] !== "-b",
    );
    const dir = join(home, "cronhub-backup-repo");
    mkdirSync(join(dir, ".git"), { recursive: true });
    await syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" }, "new-branch");
    expect(calls).toEqual([
      ["-C", dir, "remote", "set-url", "origin", "https://github.com/o/r.git"],
      ["-C", dir, "fetch", "origin"],
      ["-C", dir, "checkout", "new-branch"],
      ["-C", dir, "checkout", "-b", "new-branch"],
    ]);
    rmSync(home, { recursive: true, force: true });
  });

  it("非法分支与非法仓库拒绝", async () => {
    const home = tmpHome();
    const { exec } = recordingExec();
    await expect(syncBackupRepo("https://github.com/o/r.git", { home, exec, token: "test-token" }, "../evil")).rejects.toThrow(/分支/);
    await expect(syncBackupRepo("https://example.com/x.git", { home, exec, token: "test-token" }, "ct8")).rejects.toThrow(/仓库地址/);
    rmSync(home, { recursive: true, force: true });
  });
});

describe("ensureBackupSetup（分支）", () => {
  it("分支写进 settings、config 与 backup.sh；不传分支沿用已有", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    writeFileSync(deps.configPath, JSON.stringify({ SCHEDULER_MODE: "interval" }));
    const { store, map } = memStore();
    const base = { home, appDir: deps.appDir, configPath: deps.configPath, resolveAccountToken: deps.resolveAccountToken };
    await ensureBackupSetup("git@github.com:o/r.git", store, base, "ct8", 1);
    expect(map.get("backup_branch")).toBe("ct8");
    expect(map.get("backup_repo")).toBe("https://github.com/o/r.git");
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_BRANCH).toBe("ct8");
    expect(cfg.BACKUP_REPO).toBe("https://github.com/o/r.git");
    expect(readFileSync(join(home, "backup.sh"), "utf8")).toContain("BRANCH='ct8'");
    // 只换仓库、不传分支：沿用 ct8，不重置
    await ensureBackupSetup("git@github.com:o/r2.git", store, base, undefined, 1);
    expect(map.get("backup_branch")).toBe("ct8");
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("https://github.com/o/r2.git");
    expect(script).toContain("BRANCH='ct8'");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("handleBackupAdmin（分支）", () => {
  function adminReq(path: string, method: string, body?: unknown): Request {
    return new Request(`http://x${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("config：保存分支、非法分支 400、传空字符串改回默认分支", async () => {
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    const { store, map } = memStore();
    const admin = { isAdmin: async () => true, store, deps };
    const bad = await handleBackupAdmin(
      adminReq("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", branch: "../evil" }),
      admin,
    );
    expect(bad.status).toBe(400);
    const ok = await handleBackupAdmin(
      adminReq("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", branch: "ct8" }),
      admin,
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { data: { branch: string } }).data.branch).toBe("ct8");
    expect(map.get(KEY_BACKUP_BRANCH)).toBe("ct8");
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_BRANCH).toBe("ct8");
    const ok2 = await handleBackupAdmin(
      adminReq("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", branch: "" }),
      admin,
    );
    expect(ok2.status).toBe(200);
    expect(((await ok2.json()) as { data: { branch: string } }).data.branch).toBe("");
    const anon = await handleBackupAdmin(adminReq("/api/backup/status", "GET"), {
      isAdmin: async () => false,
      store,
      deps,
    });
    expect(anon.status).toBe(401);
    rmSync(home, { recursive: true, force: true });
  });

  it("list：按配置分支同步后列出该分支的 zip", async () => {
    const home = tmpHome();
    const execCalls: string[][] = [];
    const exec: ExecFn = async (_f, args) => {
      execCalls.push([...args]);
      return { ok: true, output: "" };
    };
    const deps = makeDeps(home, { exec });
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(join(repoDir, ".git"), { recursive: true });
    writeFileSync(join(repoDir, "Cronhub-2026-12-07-02-30-00.zip"), "z");
    const { store } = memStore({ [KEY_BACKUP_REPO]: "git@github.com:o/r.git", [KEY_BACKUP_BRANCH]: "ct8", [KEY_BACKUP_ACCOUNT_ID]: "1" });
    const admin = { isAdmin: async () => true, store, deps };
    const res = await handleBackupAdmin(adminReq("/api/backup/list", "GET"), admin);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { zips: Array<{ name: string }> } };
    expect(body.data.zips.map((z) => z.name)).toEqual(["Cronhub-2026-12-07-02-30-00.zip"]);
    expect(execCalls.some((c) => c.includes("checkout") && c.includes("ct8"))).toBe(true);
    rmSync(home, { recursive: true, force: true });
  });

  it("restore：按配置分支同步后从该分支恢复", async () => {
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec });
    const { store } = memStore({ [KEY_BACKUP_REPO]: "git@github.com:o/r.git", [KEY_BACKUP_BRANCH]: "ct8", [KEY_BACKUP_ACCOUNT_ID]: "1" });
    writeFileSync(join(deps.appDir, "cronhub.db"), "old-db");
    writeFileSync(join(deps.appDir, "config.json"), "{}");
    const repoDir = join(home, "cronhub-backup-repo");
    mkdirSync(repoDir, { recursive: true });
    execFileSync("git", ["init", "-q"], { cwd: repoDir, stdio: "ignore" });
    execFileSync(
      "python3",
      ["-c", "import zipfile;z=zipfile.ZipFile('Cronhub-2026-12-07-02-30-00.zip','w');z.writestr('cronhub.db','new-db');z.writestr('config.json','{}')"],
      { cwd: repoDir },
    );
    execFileSync("git", ["add", "-A"], { cwd: repoDir, stdio: "ignore" });
    execFileSync("git", ["commit", "-qm", "backup"], {
      cwd: repoDir,
      stdio: "ignore",
      env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" },
    });
    const admin = { isAdmin: async () => true, store, deps };
    const res = await handleBackupAdmin(
      adminReq("/api/backup/restore", "POST", { file: "Cronhub-2026-12-07-02-30-00.zip" }),
      admin,
    );
    expect(res.status).toBe(200);
    expect(readFileSync(join(deps.appDir, "cronhub.db"), "utf8")).toBe("new-db");
    rmSync(home, { recursive: true, force: true });
  });
});

describe("备份复用账号 Token", () => {
  const TOKEN = "ghp_testtokenvalue0123456789";
  const resolver = async (id: number) => (id === 7 ? TOKEN : null);

  it("Token 版脚本：https 地址、credential helper 读 env、无 Token 明文、env 缺失报错", () => {
    const s = buildBackupScriptContent({
      appDir: "/a",
      backupDir: "/b",
      backupRepo: "https://github.com/o/r.git",
    });
    expect(s).toContain("git clone https://github.com/o/r.git");
    expect(s).toContain("credential.helper");
    expect(s).toContain(`password=$${BACKUP_TOKEN_ENV}`);
    expect(s).toContain(`未提供 GitHub Token（${BACKUP_TOKEN_ENV}）`);
    expect(s).not.toContain(TOKEN);
    expect(s).not.toContain("GIT_SSH_COMMAND");
  });

  it("脚本带 zip 大小警告行（超 50MB 警告、不拦截不分片）", () => {
    const s = buildBackupScriptContent({
      appDir: "/a",
      backupDir: "/b",
      backupRepo: "https://github.com/o/r.git",
    });
    expect(s).toContain('if [ "$BYTES" -gt 52428800 ]');
    expect(s).toContain('echo "BACKUP_SIZE_WARNING name=$NAME bytes=$BYTES"');
    expect(s).toContain("已超过 50MB，接近 GitHub 单文件 100MB 上限");
    expect(s).not.toContain("split -b");
    expect(s.indexOf("52428800")).toBeLessThan(s.indexOf("git add -A"));
  });

  it("ensureBackupSetup：双写 accountId、脚本 https；账号不存在/未选拒绝", async () => {
    const home = tmpHome();
    const deps = makeDeps(home);
    const { store, map } = memStore();
    await ensureBackupSetup(
      "o/r",
      store,
      { home, appDir: deps.appDir, configPath: deps.configPath, resolveAccountToken: resolver },
      "",
      7,
    );
    const script = readFileSync(join(home, "backup.sh"), "utf8");
    expect(script).toContain("https://github.com/o/r.git");
    expect(script).not.toContain(TOKEN);
    expect(map.get(KEY_BACKUP_ACCOUNT_ID)).toBe("7");
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_ACCOUNT_ID).toBe("7");
    await expect(
      ensureBackupSetup(
        "o/r",
        store,
        { home, appDir: deps.appDir, configPath: deps.configPath, resolveAccountToken: resolver },
        "",
        99,
      ),
    ).rejects.toThrow(/账号不存在/);
    rmSync(home, { recursive: true, force: true });
  });

  it("未选账号：备份明确失败并通知，提示选账号", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const notify = vi.fn<(m: string) => Promise<void>>(async () => {});
    const exec = vi.fn<ExecFn>(async () => ({ ok: true, output: "" }));
    const deps = makeDeps(home, { exec, notifyFailure: notify, resolveAccountToken: resolver });
    const { store, map } = memStore({ [KEY_BACKUP_REPO]: "https://github.com/o/r.git" });
    const r = await startBackup(store, deps, { daily: false });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("尚未选择备份账号");
    expect(r.error).toContain("备份设置里选择 GitHub 账号");
    expect(exec).not.toHaveBeenCalled();
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("failed");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toContain("尚未选择备份账号");
    rmSync(home, { recursive: true, force: true });
  });

  it("zip 超 50MB：成功后经通知渠道警告；无警告行不发", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const warn = vi.fn<(m: string) => Promise<void>>(async () => {});
    let output = "BACKUP_SIZE_WARNING name=Cronhub-2026-12-10-02-30-00.zip bytes=62914560";
    const exec: ExecFn = async () => ({ ok: true, output });
    const deps = makeDeps(home, { exec, notifyWarning: warn, resolveAccountToken: resolver });
    const { store } = memStore({
      [KEY_BACKUP_REPO]: "https://github.com/o/r.git",
      [KEY_BACKUP_ACCOUNT_ID]: "7",
    });
    const r = await startBackup(store, deps, { daily: false });
    expect(r.ok).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("60.0 MB");
    expect(warn.mock.calls[0][0]).toContain("100MB");
    output = "";
    const r2 = await startBackup(store, deps, { daily: true });
    expect(r2.ok).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    rmSync(home, { recursive: true, force: true });
  });

  it("startBackup Token 方式：env 注入 Token 与 credential helper；账号被删明确失败不回退", async () => {
    _resetBackupLock();
    const home = tmpHome();
    const calls: Array<{ args: string[]; env?: NodeJS.ProcessEnv }> = [];
    const exec: ExecFn = async (_f, args, opts) => {
      calls.push({ args, env: opts?.env });
      return { ok: true, output: "" };
    };
    const deps = makeDeps(home, { exec, resolveAccountToken: resolver });
    const { store, map } = memStore({
      [KEY_BACKUP_REPO]: "git@github.com:o/r.git",
      [KEY_BACKUP_ACCOUNT_ID]: "7",
    });
    const r = await startBackup(store, deps, { daily: false });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].env?.[BACKUP_TOKEN_ENV]).toBe(TOKEN);
    expect(calls[0].env?.GIT_CONFIG_KEY_0).toBe("credential.helper");
    expect(calls[0].env?.GIT_CONFIG_VALUE_0).not.toContain(TOKEN);
    // 自迁移已把脚本切成 Token 版
    expect(readFileSync(join(home, "backup.sh"), "utf8")).toContain("https://github.com/o/r.git");
    // 账号被删：明确失败
    map.set(KEY_BACKUP_ACCOUNT_ID, "99");
    const r2 = await startBackup(store, deps, { daily: false });
    expect(r2.ok).toBe(false);
    expect(r2.error).toContain("账号不存在");
    expect(map.get(KEY_BACKUP_LAST_STATUS)).toBe("failed");
    rmSync(home, { recursive: true, force: true });
  });

  it("syncBackupRepo Token 方式：https 远程 + env 注入，参数里无 Token", async () => {
    const home = tmpHome();
    const calls: Array<{ args: string[]; env?: NodeJS.ProcessEnv }> = [];
    const exec: ExecFn = async (_f, args, opts) => {
      calls.push({ args, env: opts?.env });
      return { ok: true, output: "" };
    };
    await syncBackupRepo("git@github.com:o/r.git", { home, exec, token: TOKEN });
    expect(calls[0].args).toContain("https://github.com/o/r.git");
    expect(calls[0].args.join(" ")).not.toContain(TOKEN);
    expect(calls[0].env?.[BACKUP_TOKEN_ENV]).toBe(TOKEN);
    rmSync(home, { recursive: true, force: true });
  });

  it("config 保存 accountId：校验账号、status 返回、备份可选（0 清除/开启或填仓库时拒绝）、key 接口已删除", async () => {
    const home = tmpHome();
    const deps = makeDeps(home, { exec: okExec, resolveAccountToken: resolver });
    const { store, map } = memStore();
    const admin = { isAdmin: async () => true, store, deps };
    const req = (path: string, method: string, body?: unknown) =>
      new Request(`http://x${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const bad = await handleBackupAdmin(
      req("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", repo: "o/r", branch: "", accountId: 99 }),
      admin,
    );
    expect(bad.status).toBe(400);
    const ok = await handleBackupAdmin(
      req("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", repo: "o/r", branch: "", accountId: 7 }),
      admin,
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { data: { accountId: number } }).data.accountId).toBe(7);
    expect(map.get(KEY_BACKUP_ACCOUNT_ID)).toBe("7");
    // 填了仓库地址但没账号：拒绝
    const zero = await handleBackupAdmin(
      req("/api/backup/config", "POST", { enabled: false, time: "02:30", timezone: "Asia/Shanghai", repo: "o/r", branch: "", accountId: 0 }),
      admin,
    );
    expect(zero.status).toBe(400);
    // 开启定时备份但选不使用备份：拒绝
    const zeroEnabled = await handleBackupAdmin(
      req("/api/backup/config", "POST", { enabled: true, time: "02:30", timezone: "Asia/Shanghai", branch: "", accountId: 0 }),
      admin,
    );
    expect(zeroEnabled.status).toBe(400);
    expect(map.get(KEY_BACKUP_ACCOUNT_ID)).toBe("7");
    // 不使用备份：关定时 + accountId=0 保存成功，账号双写清除，时间照常保存
    const optOut = await handleBackupAdmin(
      req("/api/backup/config", "POST", { enabled: false, time: "03:00", timezone: "Asia/Shanghai", branch: "", accountId: 0 }),
      admin,
    );
    expect(optOut.status).toBe(200);
    expect(((await optOut.json()) as { data: { accountId: number; enabled: boolean } }).data.accountId).toBe(0);
    expect(map.get(KEY_BACKUP_ACCOUNT_ID)).toBe("0");
    expect(map.get(KEY_BACKUP_TIME)).toBe("03:00");
    const cfg = JSON.parse(readFileSync(deps.configPath, "utf8")) as Record<string, string>;
    expect(cfg.BACKUP_ACCOUNT_ID).toBe("0");
    const key = await handleBackupAdmin(req("/api/backup/key", "GET"), admin);
    expect(key.status).toBe(404);
    rmSync(home, { recursive: true, force: true });
  });
});
