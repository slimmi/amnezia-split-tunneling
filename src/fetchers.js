import { createHash } from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs/promises";
import path from "node:path";
import {
    normalizeCidrs,
    PRIVATE_CIDRS,
    SPECIAL_CIDRS
} from "./cidr.js";
import { fetchMaxMindCountry } from "./maxmind.js";

const DEFAULT_CACHE_DIR = ".cache";

export async function fetchRule(rule, config, options = {}) {
    if (typeof rule !== "string") {
        throw new Error(`Rule must be a string: ${String(rule)}`);
    }

    if (rule === "geoip:private") {
        return entriesFromCidrs(PRIVATE_CIDRS, rule);
    }

    if (rule === "geoip:special") {
        return entriesFromCidrs(SPECIAL_CIDRS, rule);
    }

    if (rule.startsWith("geoip:")) {
        const country = rule.slice("geoip:".length).toLowerCase();

        if (!/^[a-z]{2}$/.test(country)) {
            throw new Error(`Invalid GeoIP country code: ${country}`);
        }

        return fetchGeoipCountry({
            country,
            config,
            useCache: options.useCache ?? true
        });
    }

    if (rule.startsWith("cidr:")) {
        return entriesFromCidrs([rule.slice("cidr:".length)], rule);
    }

    if (rule.startsWith("file:")) {
        const fileName = rule.slice("file:".length);
        const filePath = path.resolve(options.baseDir ?? process.cwd(), fileName);
        const text = await fs.readFile(filePath, "utf8");

        return parseCidrText(text, `file:${fileName}`);
    }

    if (rule.startsWith("url:")) {
        return fetchCidrUrl(rule.slice("url:".length), config, options);
    }

    if (rule.startsWith("domain:")) {
        return resolveDomain(rule.slice("domain:".length), config, options);
    }

    throw new Error(`Unsupported rule: ${rule}`);
}

async function fetchGeoipCountry({ country, config, useCache }) {
    const geoipConfig = config.sources?.geoip ?? {};
    const provider = geoipConfig.provider ?? "maxmind";
    const fallbackProvider = Object.hasOwn(geoipConfig, "fallbackProvider")
        ? geoipConfig.fallbackProvider
        : "ipdeny";

    try {
        return await fetchGeoipProvider(provider, { country, config, useCache });
    } catch (primaryError) {
        if (!fallbackProvider || fallbackProvider === provider) {
            throw primaryError;
        }

        try {
            const entries = await fetchGeoipProvider(fallbackProvider, {
                country,
                config,
                useCache
            });

            return entries.map((entry) => ({
                ...entry,
                fallbackFrom: provider,
                fallbackReason: primaryError.message
            }));
        } catch (fallbackError) {
            throw new Error(
                `GeoIP providers failed: ${provider}: ${primaryError.message}; ` +
                `${fallbackProvider}: ${fallbackError.message}`
            );
        }
    }
}

function fetchGeoipProvider(provider, options) {
    if (provider === "maxmind") {
        return fetchMaxMindCountry(options);
    }

    if (provider === "ipdeny") {
        return fetchIpdenyCountry(options);
    }

    throw new Error(`Unsupported GeoIP provider: ${provider}`);
}

async function fetchIpdenyCountry({ country, config, useCache }) {
    const geoipConfig = config.sources?.geoip ?? {};
    const ipdenyConfig = geoipConfig.ipdeny ?? {};
    const aggregated = ipdenyConfig.aggregated ?? geoipConfig.aggregated ?? true;
    const cacheTtlHours = ipdenyConfig.cacheTtlHours ?? geoipConfig.cacheTtlHours ?? 24;

    const fileName = aggregated
        ? `${country}-aggregated.zone`
        : `${country}.zone`;

    const directory = aggregated ? "aggregated" : "countries";
    const url = `https://www.ipdeny.com/ipblocks/data/${directory}/${fileName}`;

    const cachePath = path.join(DEFAULT_CACHE_DIR, "ipdeny", fileName);

    let text = null;

    if (useCache) {
        text = await readFreshCache(cachePath, cacheTtlHours);
    }

    if (!text) {
        text = await fetchText(url);
        parseIpdenyEntries(text, country, url);
        await writeCache(cachePath, text);
    }

    return parseIpdenyEntries(text, country, url);
}

function parseIpdenyEntries(text, country, url) {
    return parseCidrText(text, `geoip:${country}`).map((entry) => ({
        ...entry,
        provider: "ipdeny",
        url
    }));
}

function parseCidrText(text, source) {
    const entries = text
        .split(/\r?\n/g)
        .map((line) => line.trim())
        .filter(Boolean)
        .filter((line) => !line.startsWith("#"))
        .map((cidr) => ({
            cidr,
            source
        }));

    normalizeCidrs(entries);

    return entries;
}

async function fetchCidrUrl(url, config, options) {
    let parsedUrl;

    try {
        parsedUrl = new URL(url);
    } catch {
        throw new Error(`Invalid CIDR list URL: ${url}`);
    }

    if (!new Set(["http:", "https:"]).has(parsedUrl.protocol)) {
        throw new Error(`Unsupported CIDR list URL protocol: ${parsedUrl.protocol}`);
    }

    const ttlHours = config.sources?.url?.cacheTtlHours ?? 24;
    const cacheKey = createHash("sha256").update(url).digest("hex");
    const cachePath = path.join(DEFAULT_CACHE_DIR, "url", `${cacheKey}.txt`);
    let text = null;

    if (options.useCache ?? true) {
        text = await readFreshCache(cachePath, ttlHours);
    }

    if (!text) {
        text = await fetchText(url);
        parseCidrText(text, `url:${url}`);
        await writeCache(cachePath, text);
    }

    return parseCidrText(text, `url:${url}`);
}

async function resolveDomain(domain, config, options) {
    const normalizedDomain = domain.trim().toLowerCase();

    if (!isValidDomain(normalizedDomain)) {
        throw new Error(`Invalid domain: ${domain}`);
    }

    const ttlHours = config.sources?.dns?.cacheTtlHours ?? 1;
    const cachePath = path.join(DEFAULT_CACHE_DIR, "dns", `${normalizedDomain}.json`);
    let addresses = null;

    if (options.useCache ?? true) {
        const cached = await readFreshCache(cachePath, ttlHours);

        if (cached) {
            try {
                addresses = JSON.parse(cached);

                if (!Array.isArray(addresses) || addresses.length === 0) {
                    addresses = null;
                } else {
                    entriesFromAddresses(addresses, normalizedDomain);
                }
            } catch {
                addresses = null;
            }
        }
    }

    if (!addresses) {
        const resolver = options.resolveDomain ?? ((name) => dns.resolve4(name));
        addresses = await resolver(normalizedDomain);

        if (!Array.isArray(addresses) || addresses.length === 0) {
            throw new Error(`Domain has no IPv4 addresses: ${normalizedDomain}`);
        }

        entriesFromAddresses(addresses, normalizedDomain);
        await writeCache(cachePath, JSON.stringify(addresses));
    }

    return entriesFromAddresses(addresses, normalizedDomain);
}

function entriesFromAddresses(addresses, domain) {
    return entriesFromCidrs(
        addresses.map((address) => `${address.address ?? address}/32`),
        `domain:${domain}`
    );
}

function entriesFromCidrs(cidrs, source) {
    const entries = cidrs.map((cidr) => ({ cidr, source }));
    normalizeCidrs(entries);
    return entries;
}

function isValidDomain(domain) {
    if (domain.length === 0 || domain.length > 253 || !domain.includes(".")) {
        return false;
    }

    return domain.split(".").every((label) =>
        /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
    );
}

async function fetchText(url) {
    const response = await fetch(url, {
        headers: {
            "User-Agent": "amnezia-split/0.1.0"
        }
    });

    if (!response.ok) {
        throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }

    return response.text();
}

async function readFreshCache(filePath, ttlHours) {
    try {
        const stat = await fs.stat(filePath);
        const ageMs = Date.now() - stat.mtimeMs;
        const ttlMs = ttlHours * 60 * 60 * 1000;

        if (ageMs > ttlMs) {
            return null;
        }

        return fs.readFile(filePath, "utf8");
    } catch {
        return null;
    }
}

async function writeCache(filePath, content) {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, "utf8");
}
