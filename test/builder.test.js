import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildProfile, toAmneziaSiteList } from "../src/builder.js";
import { loadProjectEnv } from "../src/env.js";

test("formats CIDRs for AmneziaVPN import", () => {
    assert.deepEqual(toAmneziaSiteList(["1.2.3.0/24"]), [
        { hostname: "1.2.3.0/24", ip: "" }
    ]);
});

test("loads MaxMind credentials from an env file", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));
    const envPath = path.join(tempDir, ".env");
    const accountVariable = "AMNEZIA_SPLIT_TEST_ACCOUNT";

    try {
        await fs.writeFile(envPath, `${accountVariable}=12345\n`, "utf8");
        delete process.env[accountVariable];

        assert.equal(loadProjectEnv(envPath), true);
        assert.equal(process.env[accountVariable], "12345");
    } finally {
        delete process.env[accountVariable];
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("applies profile exclusions and writes AmneziaVPN JSON", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));
    const outPath = path.join(tempDir, "ip-list.json");
    const explainPath = path.join(tempDir, "explain.txt");

    try {
        const result = await buildProfile({
            config: {
                profiles: {
                    test: {
                        include: ["cidr:10.0.0.0/30"],
                        exclude: ["cidr:10.0.0.1/32"]
                    }
                }
            },
            profileName: "test",
            outPath,
            explainPath
        });

        assert.deepEqual(result.cidrs, ["10.0.0.0/32", "10.0.0.2/31"]);
        assert.deepEqual(JSON.parse(await fs.readFile(outPath, "utf8")), [
            { hostname: "10.0.0.0/32", ip: "" },
            { hostname: "10.0.0.2/31", ip: "" }
        ]);

        const explain = await fs.readFile(explainPath, "utf8");
        assert.match(explain, /excluded cidrs: 1/);
        assert.match(explain, /10\.0\.0\.1\/32  cidr:10\.0\.0\.1\/32/);
    } finally {
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});
