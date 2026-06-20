import fs from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";
import { normalizeCidrs } from "./cidr.js";

const DEFAULT_CACHE_DIR = ".cache";
const DOWNLOAD_URL =
    "https://download.maxmind.com/geoip/databases/GeoLite2-Country-CSV/download?suffix=zip";

export async function fetchMaxMindCountry({ country, config, useCache }) {
    const geoipConfig = config.sources?.geoip ?? {};
    const maxMindConfig = geoipConfig.maxmind ?? {};
    const cacheTtlHours = maxMindConfig.cacheTtlHours ?? 168;
    const cachePath = path.join(DEFAULT_CACHE_DIR, "maxmind", `${country}.zone`);
    let text = null;

    if (useCache) {
        text = await readFreshCache(cachePath, cacheTtlHours);
    }

    if (!text) {
        const accountId = maxMindConfig.accountId ?? process.env.MAXMIND_ACCOUNT_ID;
        const licenseKey = maxMindConfig.licenseKey ?? process.env.MAXMIND_LICENSE_KEY;

        if (!accountId || !licenseKey) {
            throw new Error(
                "MaxMind credentials are missing; set MAXMIND_ACCOUNT_ID and MAXMIND_LICENSE_KEY"
            );
        }

        const archive = await downloadArchive(accountId, licenseKey);
        const cidrs = parseMaxMindArchive(archive, country);
        text = `${cidrs.join("\n")}\n`;
        await writeCache(cachePath, text);
    }

    return parseCachedEntries(text, country);
}

export function parseMaxMindArchive(archive, country) {
    const zip = new AdmZip(Buffer.from(archive));
    const locationEntry = findEntry(zip, /GeoLite2-Country-Locations-en\.csv$/);
    const blocksEntry = findEntry(zip, /GeoLite2-Country-Blocks-IPv4\.csv$/);
    const locations = parseCsv(locationEntry.getData().toString("utf8"));
    const blocks = parseCsv(blocksEntry.getData().toString("utf8"));
    const countryByGeonameId = new Map(
        locations.map((row) => [row.geoname_id, row.country_iso_code?.toLowerCase()])
    );
    const cidrs = blocks
        .filter((row) => {
            const geonameId = row.geoname_id || row.registered_country_geoname_id;
            return countryByGeonameId.get(geonameId) === country;
        })
        .map((row) => row.network);

    if (cidrs.length === 0) {
        throw new Error(`MaxMind returned no IPv4 networks for country: ${country}`);
    }

    return normalizeCidrs(cidrs.map((cidr) => ({ cidr })));
}

async function downloadArchive(accountId, licenseKey) {
    const authorization = Buffer.from(`${accountId}:${licenseKey}`).toString("base64");
    const response = await fetch(DOWNLOAD_URL, {
        headers: {
            Authorization: `Basic ${authorization}`,
            "User-Agent": "amnezia-split/0.1.0"
        }
    });

    if (!response.ok) {
        throw new Error(`Failed to download MaxMind GeoLite2: ${response.status}`);
    }

    return response.arrayBuffer();
}

function parseCachedEntries(text, country) {
    const entries = text
        .split(/\r?\n/g)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((cidr) => ({
            cidr,
            source: `geoip:${country}`,
            provider: "maxmind",
            url: DOWNLOAD_URL
        }));

    normalizeCidrs(entries);
    return entries;
}

function findEntry(zip, pattern) {
    const entry = zip.getEntries().find((candidate) => pattern.test(candidate.entryName));

    if (!entry) {
        throw new Error(`Invalid MaxMind archive: missing ${pattern.source}`);
    }

    return entry;
}

function parseCsv(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/g).filter(Boolean);
    const headers = parseCsvLine(lines.shift());

    return lines.map((line) => {
        const values = parseCsvLine(line);
        return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
    });
}

function parseCsvLine(line) {
    const values = [];
    let value = "";
    let quoted = false;

    for (let index = 0; index < line.length; index += 1) {
        const character = line[index];

        if (character === '"') {
            if (quoted && line[index + 1] === '"') {
                value += '"';
                index += 1;
            } else {
                quoted = !quoted;
            }
        } else if (character === "," && !quoted) {
            values.push(value);
            value = "";
        } else {
            value += character;
        }
    }

    values.push(value);
    return values;
}

async function readFreshCache(filePath, ttlHours) {
    try {
        const stat = await fs.stat(filePath);

        if (Date.now() - stat.mtimeMs > ttlHours * 60 * 60 * 1000) {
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
