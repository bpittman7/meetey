#!/usr/bin/env node
/*
 * Copyright 2026 John Joseph
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

const [,, command, ...args] = process.argv;

const HELP = `
Usage: npx jej2k5/meetey <command>

Commands:
  install   Install meetey — builds the Swift binary, downloads the Whisper
            model, registers the MCP server and /meetey skill in Claude Code
  update    Rebuild the Swift binary and refresh the MCP server and skill
  status    Show what's installed and whether everything is wired up correctly
  verify    Prove this machine can record and transcribe, by doing both
  watch     Watch for meetings and offer to record them
            (enable | disable | status | logs)
  reconstruct [directory] [--write]  Preview or persist legacy manifests
  evidence <meeting-id> <directory> [whisper-json|-] [frame-index]
            Export local typed evidence as JSON to stdout (read-only)

Examples:
  npx jej2k5/meetey install
  npx jej2k5/meetey update
  npx jej2k5/meetey status
  npx jej2k5/meetey watch enable
`;

switch (command) {
  case "evidence": {
    const { importEvidence } = await import('../mcp-server/evidence.js');
    if (args.length < 2 || args.length > 4) throw new Error('Usage: meetey evidence <meeting-id> <directory> [whisper-json|-] [frame-index]');
    const [meetingId, root, whisper, frameIndexPath] = args;
    console.log(JSON.stringify(importEvidence({ root, meetingId, whisperPath:whisper === '-' ? undefined : whisper, frameIndexPath }),null,2));
    break;
  }
  case "reconstruct": {
    const { reconstructLegacy } = await import("../mcp-server/legacy-reconstruction.js");
    const { homedir } = await import("node:os");
    const { join } = await import("node:path");
    const dirs = args.filter(a=>a !== '--write');
    if (dirs.length > 1 || dirs.some(a=>a.startsWith('-'))) throw new Error('Usage: meetey reconstruct [directory] [--write]');
    console.log(JSON.stringify(reconstructLegacy(dirs[0] ?? join(homedir(),'.meetey','recordings'), {write:args.includes('--write')}),null,2));
    break;
  }
  case "install": {
    const { install } = await import("./commands/install.js");
    await install();
    break;
  }
  case "update": {
    const { update } = await import("./commands/update.js");
    await update();
    break;
  }
  case "status": {
    const { status } = await import("./commands/status.js");
    await status();
    break;
  }
  case "verify": {
    const { verify } = await import("./commands/verify.js");
    process.exit(verify() ? 0 : 1);
  }
  case "watch": {
    const { watch } = await import("./commands/watch.js");
    watch(args[0]);
    break;
  }
  case "--version":
  case "-v": {
    const { readFileSync } = await import("fs");
    const { join, dirname } = await import("path");
    const { fileURLToPath } = await import("url");
    const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"));
    console.log(pkg.version);
    break;
  }
  default:
    console.log(command ? `Unknown command: ${command}\n` : "");
    console.log(HELP);
    process.exit(command ? 1 : 0);
}
