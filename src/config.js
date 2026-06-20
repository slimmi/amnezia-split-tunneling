import fs from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";

export async function loadConfig(configPath) {
    const absolutePath = path.resolve(configPath);
    const raw = await fs.readFile(absolutePath, "utf8");
    const config = YAML.parse(raw);

    if (!config || typeof config !== "object") {
        throw new Error("Invalid config");
    }

    if (!config.profiles || typeof config.profiles !== "object") {
        throw new Error("Config should contain profiles");
    }

    return config;
}