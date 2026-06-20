#!/usr/bin/env node

import path from "node:path";
import { Command } from "commander";
import { loadConfig } from "./config.js";
import { buildProfile } from "./builder.js";
import { loadProjectEnv } from "./env.js";

loadProjectEnv();

const program = new Command();

program
    .name("amnezia-split")
    .description("Generate Amnezia VPN split tunneling ip-list.json")
    .version("0.1.0");

program
    .command("list")
    .description("List profiles")
    .option("-c, --config <path>", "Config path", "amnezia-split.yaml")
    .action(async (options) => {
        const config = await loadConfig(options.config);

        for (const [name, profile] of Object.entries(config.profiles ?? {})) {
            console.log(`${name} - ${profile.description ?? ""}`);
        }
    });

program
    .command("build")
    .description("Build Amnezia ip-list.json")
    .argument("<profile>", "Profile name")
    .option("-c, --config <path>", "Config path", "amnezia-split.yaml")
    .option("-o, --out <path>", "Output file")
    .option("--txt <path>", "Also write txt file")
    .option("--explain <path>", "Write explain report")
    .option("--no-cache", "Do not use cache")
    .action(async (profileName, options) => {
        const config = await loadConfig(options.config);

        const result = await buildProfile({
            config,
            profileName,
            outPath: options.out,
            txtPath: options.txt,
            explainPath: options.explain,
            useCache: options.cache,
            baseDir: path.dirname(path.resolve(options.config))
        });

        console.log(`Profile: ${result.profileName}`);
        console.log(`Mode: ${result.mode}`);
        console.log(`CIDRs: ${result.cidrs.length}`);
        console.log(`Output: ${result.outPath}`);

        for (const warning of result.warnings) {
            console.warn(`Warning: ${warning}`);
        }

        if (result.txtPath) {
            console.log(`TXT: ${result.txtPath}`);
        }

        if (result.explainPath) {
            console.log(`Explain: ${result.explainPath}`);
        }
    });

program.parseAsync().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
});
