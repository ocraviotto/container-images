// The od daemon ships two archive installers that use tar 7's stream API
// (tar.x({...}) piped into stream.pipeline). tar 8 exposes extract() as an
// async function that reads a file path or input instead of returning a
// Writable stream. Rewrite those compiled call sites after the tar overlay
// is installed; any unpatched tar stream import fails the build loudly.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const distDir = process.argv[2] ?? '/app/apps/daemon/dist';

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile() && /\.(?:m|c)?js$/.test(entry.name)) files.push(path);
  }
  return files;
}

function findMatching(text, openIndex, open, close) {
  let depth = 0;
  let quote = '';
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      const newline = text.indexOf('\n', i + 2);
      if (newline === -1) return -1;
      i = newline;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (ch === open) depth += 1;
    if (ch === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const PIPELINE_CALL = /await\s+pipeline\s*\(/g;
const STREAM_ARGS = /^\s*fs\.createReadStream\s*\(\s*([A-Za-z_$][\w$]*)\s*\)\s*,\s*([A-Za-z_$][\w$]*)\s*\(/s;

function patchTarStreams(path, source) {
  const edits = [];
  PIPELINE_CALL.lastIndex = 0;
  let match;
  while ((match = PIPELINE_CALL.exec(source)) !== null) {
    const pipelineOpen = match.index + match[0].lastIndexOf('(');
    const pipelineClose = findMatching(source, pipelineOpen, '(', ')');
    if (pipelineClose === -1) {
      throw new Error(`${path}: could not find end of pipeline call`);
    }
    const inner = source.slice(pipelineOpen + 1, pipelineClose);
    const args = STREAM_ARGS.exec(inner);
    if (!args) continue;
    const [, archiveVar, tarFn] = args;
    const tarOpen = pipelineOpen + 1 + args[0].length - 1;
    const tarClose = findMatching(source, tarOpen, '(', ')');
    if (tarClose === -1) {
      throw new Error(`${path}: could not find end of ${tarFn} call`);
    }
    const trailing = inner.slice(tarClose - (pipelineOpen + 1) + 1);
    if (!/^\s*,?\s*$/.test(trailing)) {
      throw new Error(`${path}: unexpected arguments after ${tarFn}: ${trailing}`);
    }
    const tarArgs = source.slice(tarOpen + 1, tarClose).trim();
    if (!tarArgs.startsWith('{') || !tarArgs.endsWith('}')) {
      throw new Error(`${path}: ${tarFn} options are not an object literal`);
    }
    const newArgs = `{ file: ${archiveVar},${tarArgs.slice(1)}`;
    edits.push({
      start: match.index,
      end: pipelineClose + 1,
      text: `await ${tarFn}(${newArgs})`,
    });
  }
  if (edits.length === 0) return { source, count: 0 };
  let patched = source;
  for (const edit of edits.reverse()) {
    patched = patched.slice(0, edit.start) + edit.text + patched.slice(edit.end);
  }
  return { source: patched, count: edits.length };
}

const TAR_IMPORT = /(?:from\s+['"]tar['"]|require\s*\(\s*['"]tar['"]\s*\))/;
let patchedFiles = 0;
let patchedCalls = 0;

for (const path of walk(distDir)) {
  const original = readFileSync(path, 'utf8');
  if (!TAR_IMPORT.test(original)) continue;
  const { source: updated, count } = patchTarStreams(path, original);
  if (count === 0) {
    if (/\b(?:createReadStream|pipeline)\b/.test(original)) {
      throw new Error(`${path}: imports tar and uses stream helpers, but no supported extraction call was patched`);
    }
    console.log(`no tar stream extraction call in ${path}; leaving unchanged`);
    continue;
  }
  writeFileSync(path, updated);
  const check = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
  if (check.status !== 0) {
    throw new Error(`${path}: patch produced invalid JavaScript\n${check.stderr}`);
  }
  patchedFiles += 1;
  patchedCalls += count;
  console.log(`patched ${count} tar extraction call(s) in ${path}`);
}

if (patchedFiles === 0 || patchedCalls === 0) {
  throw new Error(`no tar stream extraction calls found under ${distDir}`);
}
console.log(`tar 8 compatibility patch applied: ${patchedCalls} call(s) across ${patchedFiles} file(s)`);
