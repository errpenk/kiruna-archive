import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const absolute = path => fileURLToPath(new URL(path, import.meta.url));
const input = {
  workspace: absolute("./src/workspace/main.ts"),
  "brand-navigation": absolute("./src/brand-navigation.ts")
};
for (const directory of ["./src/site/", "./src/site/support/"]) {
  for (const file of readdirSync(absolute(directory))) {
    if (!file.endsWith(".ts") || file.endsWith(".d.ts")) continue;
    input[file.slice(0, -3)] = absolute(directory + file);
  }
}

export default defineConfig({
  publicDir: false,
  plugins: [vue({template: {transformAssetUrls: false}})],
  build: {
    outDir: "public/js/generated",
    emptyOutDir: true,
    target: "es2020",
    minify: process.env.NODE_ENV !== "development",
    modulePreload: false,
    rolldownOptions: {
      input,
      output: { format: "es", entryFileNames: "[name].js", assetFileNames: "[name][extname]" }
    }
  }
});
