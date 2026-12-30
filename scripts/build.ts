import { mkdir, rm } from "node:fs/promises";

const root = new URL("../", import.meta.url).pathname.replace(/\/$/, "");
const distChrome = `${root}/dist/chrome`;

async function copyFile(from: string, to: string) {
	await Bun.write(to, Bun.file(from));
}

await rm(distChrome, { recursive: true, force: true });
await mkdir(distChrome, { recursive: true });

const result = await Bun.build({
	entrypoints: [
		`${root}/src/background.ts`,
		`${root}/src/content.ts`,
		`${root}/src/options.ts`,
	],
	outdir: distChrome,
	format: "iife",
	target: "browser",
	sourcemap: "external",
	minify: false,
	throw: false,
});

if (!result.success) {
	for (const log of result.logs) {
		console.error(log);
	}
	throw new Error("Build failed");
}

await copyFile(
	`${root}/src/manifest.chrome.json`,
	`${distChrome}/manifest.json`,
);
await copyFile(`${root}/src/options.html`, `${distChrome}/options.html`);
await copyFile(`${root}/src/options.css`, `${distChrome}/options.css`);
await copyFile(`${root}/src/styles.css`, `${distChrome}/styles.css`);
for (const size of [16, 32, 48, 128]) {
	const icon = `icons/icon-${size}.png`;
	await copyFile(`${root}/src/${icon}`, `${distChrome}/${icon}`);
}

console.log("Built Chrome extension in dist/chrome");
