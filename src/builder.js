import fs from "node:fs/promises";
import path from "node:path";
import { fetchRule } from "./fetchers.js";
import {
    cidrContains,
    normalizeCidrs,
    normalizeIpv4Cidr,
    subtractCidrs
} from "./cidr.js";

export async function buildProfile({
                                       config,
                                       profileName,
                                       outPath,
                                       txtPath,
                                       explainPath,
                                       useCache = true,
                                       baseDir = process.cwd(),
                                       resolveDomain
                                   }) {
    const profile = config.profiles?.[profileName];

    if (!profile) {
        throw new Error(`Profile not found: ${profileName}`);
    }

    const include = profile.include ?? [];
    const exclude = profile.exclude ?? [];
    const domains = profile.domains ?? [];

    if (!Array.isArray(include) || !Array.isArray(exclude) || !Array.isArray(domains)) {
        throw new Error(`Profile "${profileName}" rules must be arrays`);
    }

    if (include.length === 0 && domains.length === 0) {
        throw new Error(`Profile "${profileName}" has no include rules or domains`);
    }

    const fetchOptions = { useCache, baseDir, resolveDomain };
    const includeRules = [
        ...include,
        ...domains.map((domain) => `domain:${domain}`)
    ];
    const entries = await fetchRules(includeRules, config, fetchOptions);
    const excludedEntries = await fetchRules(exclude, config, fetchOptions);
    const includedCidrs = normalizeCidrs(entries);
    const excludedCidrs = normalizeCidrs(excludedEntries);
    const warnings = collectWarnings([...entries, ...excludedEntries]);
    const cidrs = excludedCidrs.length === 0
        ? includedCidrs
        : subtractCidrs(includedCidrs, excludedCidrs);


    const finalOutPath =
        outPath ?? path.join("dist", `${profileName}.ip-list.json`);

    await fs.mkdir(path.dirname(finalOutPath), { recursive: true });

    await fs.writeFile(
        finalOutPath,
        JSON.stringify(toAmneziaSiteList(cidrs), null, 2) + "\n",
        "utf8"
    );

    if (txtPath) {
        await fs.mkdir(path.dirname(txtPath), { recursive: true });
        await fs.writeFile(txtPath, cidrs.join("\n") + "\n", "utf8");
    }

    if (explainPath) {
        await fs.mkdir(path.dirname(explainPath), { recursive: true });
        await fs.writeFile(
            explainPath,
            buildExplainReport({
                profileName,
                profile,
                entries,
                excludedEntries,
                includedCidrs,
                excludedCidrs,
                warnings,
                cidrs
            }),
            "utf8"
        );
    }

    return {
        profileName,
        mode: profile.mode ?? "bypass-vpn",
        cidrs,
        includedCidrs,
        excludedCidrs,
        warnings,
        outPath: finalOutPath,
        txtPath,
        explainPath
    };
}

function collectWarnings(entries) {
    return [...new Set(entries
        .filter((entry) => entry.fallbackFrom)
        .map((entry) =>
            `GeoIP fallback ${entry.fallbackFrom} -> ${entry.provider}: ${entry.fallbackReason}`
        ))];
}

async function fetchRules(rules, config, options) {
    const results = [];

    for (const rule of rules) {
        results.push(...await fetchRule(rule, config, options));
    }

    return results;
}

export function toAmneziaSiteList(cidrs) {
    return cidrs.map((cidr) => ({
        hostname: cidr,
        ip: ""
    }));
}

function buildExplainReport({
                                profileName,
                                profile,
                                entries,
                                excludedEntries,
                                includedCidrs,
                                excludedCidrs,
                                warnings,
                                cidrs
                            }) {
    const sourcesByCidr = new Map();

    for (const entry of entries) {
        const cidr = normalizeIpv4Cidr(String(entry.cidr).trim());

        if (!sourcesByCidr.has(cidr)) {
            sourcesByCidr.set(cidr, []);
        }

        sourcesByCidr.get(cidr).push(formatEntrySource(entry));
    }

    const lines = [];

    lines.push(`# amnezia-split explain`);
    lines.push(``);
    lines.push(`profile: ${profileName}`);
    lines.push(`mode: ${profile.mode ?? "bypass-vpn"}`);
    lines.push(`included cidrs: ${includedCidrs.length}`);
    lines.push(`excluded cidrs: ${excludedCidrs.length}`);
    lines.push(`cidrs: ${cidrs.length}`);

    for (const warning of warnings) {
        lines.push(`warning: ${warning}`);
    }
    lines.push(``);
    lines.push(`## CIDRs`);
    lines.push(``);

    for (const cidr of cidrs) {
        let sources = [...new Set(sourcesByCidr.get(cidr) ?? [])];

        if (sources.length === 0) {
            sources = [...new Set(entries
                .filter((entry) => cidrContains(entry.cidr, cidr))
                .map(formatEntrySource))];
        }

        lines.push(`${cidr}  ${sources.join(", ")}`);
    }

    if (excludedCidrs.length > 0) {
        lines.push(``);
        lines.push(`## Excluded CIDRs`);
        lines.push(``);

        const excludedSources = new Map();

        for (const entry of excludedEntries) {
            const cidr = normalizeIpv4Cidr(String(entry.cidr).trim());
            const sources = excludedSources.get(cidr) ?? [];
            sources.push(formatEntrySource(entry));
            excludedSources.set(cidr, sources);
        }

        for (const cidr of excludedCidrs) {
            const sources = [...new Set(excludedSources.get(cidr) ?? [])];
            lines.push(`${cidr}  ${sources.join(", ")}`);
        }
    }

    return lines.join("\n") + "\n";
}

function formatEntrySource(entry) {
    return entry.provider ? `${entry.source}/${entry.provider}` : entry.source;
}
