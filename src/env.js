import path from "node:path";

export function loadProjectEnv(filePath = ".env") {
    try {
        process.loadEnvFile(path.resolve(filePath));
        return true;
    } catch (error) {
        if (error.code === "ENOENT") {
            return false;
        }

        throw error;
    }
}
