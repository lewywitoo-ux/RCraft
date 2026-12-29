import { readFile, writeFile } from "node:fs/promises";

const assets = [
  ["public/logo.png.b64", "public/logo.png"],
  ["src-tauri/icons/icon.png.b64", "src-tauri/icons/icon.png"],
  ["src-tauri/icons/icon.ico.b64", "src-tauri/icons/icon.ico"],
];

for (const [encodedPath, outputPath] of assets) {
  const encoded = (await readFile(encodedPath, "utf8")).trim();
  await writeFile(outputPath, Buffer.from(encoded, "base64"));
}
