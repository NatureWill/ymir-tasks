import { readFileSync } from 'node:fs';

// Check tracked paths and text without printing matches or storing private names in this repository.
const files = Bun.spawnSync(['git', 'ls-files', '-z']);
if (files.exitCode !== 0) throw new Error(files.stderr.toString());
const forbidden = (Bun.env.YMIR_FORBIDDEN_IDENTIFIERS ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
const nonPublicBucket =
  /\boss:\/\/(?!nw-sim-public-assets\b)|(?<![a-z0-9-])(?!nw-sim-public-assets\.|example-bucket\.)[a-z0-9-]+\.oss-[a-z0-9-]+\.aliyuncs\.com\b/i;
const privateLabel = /\b(?:internal[-_ ]only|confidential|codename|unreleased[-_ ]robot)\b/i;

for (const path of files.stdout.toString().split('\0').filter(Boolean)) {
  if (path === 'ymir') continue;
  const bytes = readFileSync(path);
  const content = bytes.includes(0) ? '' : bytes.toString();
  const text = path + '\n' + content;
  if (
    nonPublicBucket.test(text) ||
    (path !== 'scripts/check-public.ts' && privateLabel.test(text)) ||
    forbidden.some((name) => text.toLowerCase().includes(name))
  )
    throw new Error(`Found a restricted identifier or storage location in ${path}`);
}
