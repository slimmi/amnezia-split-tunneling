import assert from "node:assert/strict";
import test from "node:test";
import AdmZip from "adm-zip";
import { parseMaxMindArchive } from "../src/maxmind.js";

test("extracts country IPv4 networks from a MaxMind CSV archive", () => {
    const zip = new AdmZip();
    zip.addFile(
        "GeoLite2-Country-CSV/GeoLite2-Country-Locations-en.csv",
        Buffer.from([
            "geoname_id,locale_code,continent_code,continent_name,country_iso_code,country_name,is_in_european_union",
            "1,en,EU,Europe,RU,Russia,0",
            "2,en,NA,North America,US,United States,0"
        ].join("\n"))
    );
    zip.addFile(
        "GeoLite2-Country-CSV/GeoLite2-Country-Blocks-IPv4.csv",
        Buffer.from([
            "network,geoname_id,registered_country_geoname_id,represented_country_geoname_id,is_anonymous_proxy,is_satellite_provider",
            "5.5.0.0/16,1,1,,0,0",
            "8.8.8.0/24,2,2,,0,0"
        ].join("\n"))
    );

    assert.deepEqual(parseMaxMindArchive(zip.toBuffer(), "ru"), ["5.5.0.0/16"]);
});
