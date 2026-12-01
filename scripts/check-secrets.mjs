import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const IGNORED_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  "dist",
  "build",
  "coverage",
]);

const IGNORED_FILES = new Set([".env.example", "scripts/check-secrets.mjs"]);

const PATTERNS = [
  { name: "Google API Key", regex: /AIzaSy[0-9A-Za-z_-]{20,}/g },
  { name: "Supabase Secret Key", regex: /sb_secret_[0-9A-Za-z_-]{16,}/g },
  {
    name: "Secret Key Prefix (sk-)",
    regex: /\bsk-(?:or-v1-|proj-|live-|test-)?[0-9A-Za-z_-]{20,}\b/g,
  },
  { name: "Groq API Key", regex: /\bgsk_[0-9A-Za-z]{20,}\b/g },
  {
    name: "Supabase Service Role Key assignment",
    regex: /SUPABASE_SERVICE_ROLE_KEY\s*=\s*["']?[A-Za-z0-9._-]{20,}["']?/g,
  },
  {
    name: "Hardcoded JWT token",
    regex: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  },
];

function walk(dir, findings) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT, fullPath).replace(/\\/g, "/");

    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        walk(fullPath, findings);
      }
      continue;
    }

    if (
      IGNORED_FILES.has(relPath) ||
      entry.name === ".env.local" ||
      entry.name === ".env" ||
      entry.name.startsWith(".env.")
    ) {
      continue;
    }

    if (
      /\.(png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|pdf|docx|zip)$/i.test(
        entry.name
      )
    ) {
      continue;
    }

    const content = fs.readFileSync(fullPath, "utf8");
    for (const pattern of PATTERNS) {
      pattern.regex.lastIndex = 0;
      if (pattern.regex.test(content)) {
        findings.push({ file: relPath, secret: pattern.name });
      }
    }
  }
}

const findings = [];
walk(ROOT, findings);

if (findings.length > 0) {
  console.error("Segredos detectados no código:");
  for (const item of findings) {
    console.error(` - ${item.file}: ${item.secret}`);
  }
  process.exit(1);
}

console.log("Nenhum segredo encontrado nos arquivos versionáveis.");
