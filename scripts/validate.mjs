#!/usr/bin/env node
// Validates manifests, version lockstep, skill frontmatter and cross-references.
// No dependencies. Run: node scripts/validate.mjs
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const fail = (msg) => errors.push(msg);
const read = (rel) => readFileSync(join(root, rel), "utf8");

function json(rel) {
  try {
    return JSON.parse(read(rel));
  } catch (e) {
    fail(`${rel}: ${e.message}`);
    return null;
  }
}

// --- manifests and version lockstep ---------------------------------------
const claudePlugin = json(".claude-plugin/plugin.json");
const claudeMarket = json(".claude-plugin/marketplace.json");
const codexPlugin = json(".codex-plugin/plugin.json");
const codexMarket = json(".agents/plugins/marketplace.json");
const agyPlugin = json(".antigravity-plugin/plugin.json");

const versions = {
  ".claude-plugin/plugin.json": claudePlugin?.version,
  ".claude-plugin/marketplace.json": claudeMarket?.plugins?.[0]?.version,
  ".codex-plugin/plugin.json": codexPlugin?.version,
  ".antigravity-plugin/plugin.json": agyPlugin?.version,
};
const distinct = new Set(Object.values(versions));
if (distinct.size !== 1 || distinct.has(undefined)) {
  fail(`versions differ across manifests: ${JSON.stringify(versions)}`);
}
const version = [...distinct][0];
if (version && !/^\d+\.\d+\.\d+$/.test(version)) fail(`version "${version}" is not MAJOR.MINOR.PATCH`);

const pluginNames = new Set([
  claudePlugin?.name,
  claudeMarket?.plugins?.[0]?.name,
  codexPlugin?.name,
  codexMarket?.plugins?.[0]?.name,
  agyPlugin?.name,
]);
if (pluginNames.size !== 1 || pluginNames.has(undefined)) {
  fail(`plugin name differs across manifests: ${[...pluginNames].join(", ")}`);
}
if (claudeMarket?.name !== codexMarket?.name) {
  fail(`marketplace name differs: ${claudeMarket?.name} vs ${codexMarket?.name}`);
}
for (const [file, m] of [
  [".claude-plugin/marketplace.json", claudeMarket?.plugins?.[0]?.source],
  [".agents/plugins/marketplace.json", codexMarket?.plugins?.[0]?.source?.path],
]) {
  if (m !== "./") fail(`${file}: plugin source must be "./" (the repository root), got ${JSON.stringify(m)}`);
}
if (codexPlugin?.skills !== "./skills/") fail('.codex-plugin/plugin.json: "skills" must be "./skills/"');

// --- changelog -------------------------------------------------------------
if (version && !new RegExp(`^## \\[?${version.replaceAll(".", "\\.")}\\]?`, "m").test(read("CHANGELOG.md"))) {
  fail(`CHANGELOG.md has no "## ${version}" heading`);
}

// --- skills ----------------------------------------------------------------
function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    let [, key, val] = kv;
    if (/^[>|][+-]?$/.test(val) || val === "") {
      const parts = [];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) parts.push(lines[++i].trim());
      val = parts.join(" ");
    } else if (/^(".*"|'.*')$/.test(val)) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const skillsDir = join(root, "skills");
const skills = readdirSync(skillsDir).filter((d) => statSync(join(skillsDir, d)).isDirectory());
if (skills.length === 0) fail("skills/ holds no skill");
const readme = read("README.md");

for (const dir of skills) {
  const rel = `skills/${dir}/SKILL.md`;
  if (!existsSync(join(root, rel))) {
    fail(`${rel}: missing`);
    continue;
  }
  const text = read(rel);
  const fm = frontmatter(text);
  if (!fm) {
    fail(`${rel}: no YAML frontmatter`);
    continue;
  }
  if (fm.name !== dir) fail(`${rel}: name "${fm.name}" must equal the directory "${dir}"`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fm.name ?? "") || (fm.name ?? "").length > 64) {
    fail(`${rel}: name must be 1-64 chars of a-z, 0-9 and single hyphens, not starting or ending with a hyphen`);
  }
  if (!fm.description || fm.description.length > 1024) fail(`${rel}: description must be 1-1024 chars (got ${fm.description?.length ?? 0})`);
  if (fm.compatibility && fm.compatibility.length > 500) fail(`${rel}: compatibility exceeds 500 chars`);
  const lineCount = text.split("\n").length;
  if (lineCount > 500) fail(`${rel}: ${lineCount} lines, keep SKILL.md under 500 and move detail to references/`);

  // relative references/ links must resolve
  for (const m of text.matchAll(/`((?:references|scripts|assets)\/[^`\s]+)`/g)) {
    if (!existsSync(join(root, "skills", dir, m[1].replace(/[.,;:]+$/, "")))) fail(`${rel}: references missing file ${m[1]}`);
  }
  const evals = `skills/${dir}/evals/evals.json`;
  if (existsSync(join(root, evals))) {
    const e = json(evals);
    if (e && e.skill_name !== dir) fail(`${evals}: skill_name "${e.skill_name}" must equal "${dir}"`);
  }
  if (!readme.includes(`skills/${dir}`)) fail(`README.md: skill index does not list skills/${dir}`);
}

if (errors.length) {
  console.error(errors.map((e) => `FAIL ${e}`).join("\n"));
  process.exit(1);
}
console.log(`OK: ${skills.length} skill(s), manifests in lockstep at ${version}`);
