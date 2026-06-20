import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fetchRule } from "../src/fetchers.js";

test("uses the countries URL for non-aggregated lists", async () => {
    const originalFetch = globalThis.fetch;
    const originalCwd = process.cwd();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));
    let requestedUrl;

    globalThis.fetch = async (url) => {
        requestedUrl = url;
        return new Response("1.2.3.0/24\n");
    };

    try {
        process.chdir(tempDir);
        const entries = await fetchRule(
            "geoip:zz",
            { sources: { geoip: { aggregated: false } } },
            { useCache: false }
        );

        assert.equal(
            requestedUrl,
            "https://www.ipdeny.com/ipblocks/data/countries/zz.zone"
        );
        assert.equal(entries[0].provider, "ipdeny");
        assert.equal(entries[0].fallbackFrom, "maxmind");
    } finally {
        process.chdir(originalCwd);
        globalThis.fetch = originalFetch;
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("does not cache an invalid provider response", async () => {
    const originalFetch = globalThis.fetch;
    const originalCwd = process.cwd();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));

    globalThis.fetch = async () => new Response("<html>not a CIDR</html>\n");

    try {
        process.chdir(tempDir);

        await assert.rejects(
            fetchRule("geoip:zz", {}, { useCache: false }),
            /Invalid IPv4 CIDR/
        );
        await assert.rejects(
            fs.access(path.join(tempDir, ".cache", "ipdeny", "zz-aggregated.zone"))
        );
    } finally {
        process.chdir(originalCwd);
        globalThis.fetch = originalFetch;
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("loads CIDRs from a file relative to the config directory", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));
    const listPath = path.join(tempDir, "custom.txt");

    try {
        await fs.writeFile(listPath, "# custom\n192.0.2.0/24\n", "utf8");
        const entries = await fetchRule("file:custom.txt", {}, { baseDir: tempDir });

        assert.deepEqual(entries, [
            { cidr: "192.0.2.0/24", source: "file:custom.txt" }
        ]);
    } finally {
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("resolves a domain to IPv4 host routes", async () => {
    const originalCwd = process.cwd();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));

    try {
        process.chdir(tempDir);
        const entries = await fetchRule("domain:example.com", {}, {
            useCache: false,
            resolveDomain: async () => ["192.0.2.10", "192.0.2.11"]
        });

        assert.deepEqual(entries, [
            { cidr: "192.0.2.10/32", source: "domain:example.com" },
            { cidr: "192.0.2.11/32", source: "domain:example.com" }
        ]);
    } finally {
        process.chdir(originalCwd);
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("loads and validates a remote CIDR list", async () => {
    const originalFetch = globalThis.fetch;
    const originalCwd = process.cwd();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "amnezia-split-"));

    globalThis.fetch = async () => new Response("198.51.100.0/24\n");

    try {
        process.chdir(tempDir);
        const entries = await fetchRule(
            "url:https://example.com/networks.txt",
            {},
            { useCache: false }
        );

        assert.deepEqual(entries, [{
            cidr: "198.51.100.0/24",
            source: "url:https://example.com/networks.txt"
        }]);
    } finally {
        process.chdir(originalCwd);
        globalThis.fetch = originalFetch;
        await fs.rm(tempDir, { recursive: true, force: true });
    }
});

test("rejects unsupported GeoIP providers", async () => {
    await assert.rejects(
        fetchRule("geoip:ru", {
            sources: { geoip: { provider: "other", fallbackProvider: null } }
        }),
        /Unsupported GeoIP provider: other/
    );
});
