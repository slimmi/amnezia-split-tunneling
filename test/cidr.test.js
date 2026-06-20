import assert from "node:assert/strict";
import test from "node:test";
import {
    isValidIpv4Cidr,
    normalizeCidrs,
    normalizeIpv4Cidr,
    subtractCidrs
} from "../src/cidr.js";

test("rejects malformed and out-of-range CIDRs", () => {
    assert.equal(isValidIpv4Cidr("1.2.3.4/24/garbage"), false);
    assert.equal(isValidIpv4Cidr("256.2.3.4/24"), false);
    assert.equal(isValidIpv4Cidr("1.2.3.4/33"), false);
});

test("subtracts a host from a larger network", () => {
    assert.deepEqual(
        subtractCidrs(["10.0.0.0/24"], ["10.0.0.5/32"]),
        [
            "10.0.0.0/30",
            "10.0.0.4/32",
            "10.0.0.6/31",
            "10.0.0.8/29",
            "10.0.0.16/28",
            "10.0.0.32/27",
            "10.0.0.64/26",
            "10.0.0.128/25"
        ]
    );
});

test("canonicalizes network addresses", () => {
    assert.equal(normalizeIpv4Cidr("1.2.3.4/24"), "1.2.3.0/24");
    assert.deepEqual(
        normalizeCidrs([
            { cidr: "1.2.3.4/24" },
            { cidr: "1.2.3.0/24" }
        ]),
        ["1.2.3.0/24"]
    );
});

test("refuses a default route after canonicalization", () => {
    assert.throws(
        () => normalizeCidrs([{ cidr: "123.45.67.89/0" }]),
        /Refusing to include 0\.0\.0\.0\/0/
    );
});
