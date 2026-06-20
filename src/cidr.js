export const PRIVATE_CIDRS = [
    "10.0.0.0/8",
    "100.64.0.0/10",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.168.0.0/16",
    "224.0.0.0/4"
];

export const SPECIAL_CIDRS = [
    "0.0.0.0/8",
    "127.0.0.0/8",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "240.0.0.0/4"
];

export function isValidIpv4Cidr(value) {
    try {
        parseIpv4Cidr(value);
        return true;
    } catch {
        return false;
    }
}

export function normalizeIpv4Cidr(value) {
    const { ip, mask } = parseIpv4Cidr(value);
    const hostMask = mask === 0 ? 0 : (0xffffffff << (32 - mask)) >>> 0;
    const network = (ipv4ToInt(ip) & hostMask) >>> 0;

    return `${intToIpv4(network)}/${mask}`;
}

export function normalizeCidrs(entries) {
    const set = new Set();

    for (const entry of entries) {
        const rawCidr = String(entry.cidr).trim();

        if (!isValidIpv4Cidr(rawCidr)) {
            throw new Error(`Invalid IPv4 CIDR: ${rawCidr}`);
        }

        const cidr = normalizeIpv4Cidr(rawCidr);

        if (cidr === "0.0.0.0/0") {
            throw new Error("Refusing to include 0.0.0.0/0");
        }

        set.add(cidr);
    }

    return [...set].sort(compareCidrs);
}

export function subtractCidrs(includedCidrs, excludedCidrs) {
    const includedRanges = mergeRanges(includedCidrs.map(cidrToRange));
    const excludedRanges = mergeRanges(excludedCidrs.map(cidrToRange));
    const result = [];

    for (const included of includedRanges) {
        let fragments = [included];

        for (const excluded of excludedRanges) {
            if (excluded.end < included.start) continue;
            if (excluded.start > included.end) break;

            fragments = fragments.flatMap((fragment) =>
                subtractRange(fragment, excluded)
            );
        }

        result.push(...fragments.flatMap(rangeToCidrs));
    }

    return result.sort(compareCidrs);
}

export function cidrContains(containerCidr, containedCidr) {
    const container = cidrToRange(containerCidr);
    const contained = cidrToRange(containedCidr);

    return container.start <= contained.start && container.end >= contained.end;
}

function compareCidrs(a, b) {
    const [aIp, aMask] = a.split("/");
    const [bIp, bMask] = b.split("/");

    const diff = ipv4ToInt(aIp) - ipv4ToInt(bIp);

    if (diff !== 0) return diff;

    return Number(aMask) - Number(bMask);
}

function ipv4ToInt(ip) {
    return ip
        .split(".")
        .map(Number)
        .reduce((acc, octet) => ((acc << 8) + octet) >>> 0, 0);
}

function intToIpv4(value) {
    return [24, 16, 8, 0]
        .map((shift) => (value >>> shift) & 0xff)
        .join(".");
}

function cidrToRange(cidr) {
    const normalized = normalizeIpv4Cidr(cidr);
    const [ip, maskRaw] = normalized.split("/");
    const mask = Number(maskRaw);
    const start = ipv4ToInt(ip);
    const size = 2 ** (32 - mask);

    return { start, end: start + size - 1 };
}

function mergeRanges(ranges) {
    const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];

    for (const range of sorted) {
        const previous = merged.at(-1);

        if (previous && range.start <= previous.end + 1) {
            previous.end = Math.max(previous.end, range.end);
        } else {
            merged.push({ ...range });
        }
    }

    return merged;
}

function subtractRange(range, excluded) {
    if (excluded.end < range.start || excluded.start > range.end) {
        return [range];
    }

    const result = [];

    if (excluded.start > range.start) {
        result.push({ start: range.start, end: excluded.start - 1 });
    }

    if (excluded.end < range.end) {
        result.push({ start: excluded.end + 1, end: range.end });
    }

    return result;
}

function rangeToCidrs(range) {
    const cidrs = [];
    let start = range.start;

    while (start <= range.end) {
        let blockSize = start === 0 ? 2 ** 32 : 1;

        if (start !== 0) {
            while (start % (blockSize * 2) === 0) {
                blockSize *= 2;
            }
        }

        const remaining = range.end - start + 1;

        while (blockSize > remaining) {
            blockSize /= 2;
        }

        const mask = 32 - Math.log2(blockSize);
        cidrs.push(`${intToIpv4(start)}/${mask}`);
        start += blockSize;
    }

    return cidrs;
}

function parseIpv4Cidr(value) {
    if (typeof value !== "string") {
        throw new Error("CIDR must be a string");
    }

    const match = value.trim().match(
        /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/
    );

    if (!match) {
        throw new Error("Invalid IPv4 CIDR syntax");
    }

    const octets = match.slice(1, 5).map(Number);
    const mask = Number(match[5]);

    if (octets.some((octet) => octet > 255) || mask > 32) {
        throw new Error("IPv4 CIDR value is out of range");
    }

    return {
        ip: octets.join("."),
        mask
    };
}
