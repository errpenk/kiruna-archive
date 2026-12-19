import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const views = ["archive", "chat", "discourse", "timeline", "outside-map", "gallery"];
const input = Object.fromEntries(views.map(view => [view, "view:" + view]));
const absolute = path => fileURLToPath(new URL(path, import.meta.url));

input.workspace = absolute("./src/workspace/main.ts");

// A numbered fragment can start or end inside a function. Give Vite a complete
// entry for each view, preserving the existing script tags and global callbacks.
export default defineConfig({
  publicDir: false,
  plugins: [vue({template: {transformAssetUrls: false}}), {
    name: "kiruna-views",
    resolveId(id) {
      if (id.startsWith("view:") && Object.values(input).includes(id)) return "\0" + id;
      if (id === "../archive-search.js") return absolute("./public/js/archive-search.js");
    },
    async load(id) {
      if (!id.startsWith("\0view:")) return;
      const folder = new URL("./src/js/" + id.slice(6) + "/", import.meta.url);
      const parts = (await readdir(folder)).filter(name => /^\d\d-.*\.js$/.test(name)).sort();
      if (!parts.length) throw new Error("Missing view fragments in " + folder.pathname);
      return (await Promise.all(parts.map(name => {
        const path = fileURLToPath(new URL(name, folder));
        this.addWatchFile(path);
        return readFile(path, "utf8");
      }))).join("");
    }
  }],
  build: {
    outDir: "public/js/generated",
    emptyOutDir: false,
    target: "es2020",
    minify: process.env.NODE_ENV !== "development",
    modulePreload: false,
    rolldownOptions: {
      input,
      treeshake: false,
      output: { format: "es", entryFileNames: "[name].js", assetFileNames: "[name][extname]" }
    }
  }
});
