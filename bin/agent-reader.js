#!/usr/bin/env node
import { Command } from 'commander';
import {
  cleanCommand,
  doctorCommand,
  exportCommand,
  mcpStubCommand,
  openCommand,
  renderCommand,
  runCommandSafely,
  setupCommand,
  setupCommonCommandOptions,
  slidesCommand,
} from '../src/cli/commands.js';

const program = new Command();
program
  .name('agent-reader')
  .description('AI Agent output beautifier and slideshow generator')
  .version('1.3.6');

setupCommonCommandOptions(
  program
    .command('render [file]')
    .description('Render Markdown to beautiful HTML')
    .option('--pre-export <formats>', 'pre-generate export files (comma-separated: pdf,docx)')
    .action((file, options) => runCommandSafely(() => renderCommand(file, options))),
);

setupCommonCommandOptions(
  program
    .command('export [file]')
    .description('Export Markdown to PDF or DOCX')
    .requiredOption('--format <format>', 'output format: pdf|docx')
    .option('--page-size <size>', 'PDF page size: A4|Letter|A3', 'A4')
    .action((file, options) => runCommandSafely(() => exportCommand(file, options))),
);

setupCommonCommandOptions(
  program
    .command('slides <dir>')
    .description('Create slideshow HTML from image directory')
    .option('--auto <seconds>', 'auto play interval in seconds')
    .option('--format <format>', 'export format: pdf')
    .option('--page-size <size>', 'PDF page size: A4|Letter|A3', 'A4')
    .action((dir, options) => runCommandSafely(() => slidesCommand(dir, options))),
);

setupCommonCommandOptions(
  program
    .command('open <target>')
    .description('Open content using preferred mode (web/word/pdf/ppt)')
    .option('--as <mode>', 'open mode: auto|web|word|pdf|ppt', 'auto')
    .option('--auto <seconds>', 'auto play seconds for ppt mode')
    .option('--page-size <size>', 'PDF page size: A4|Letter|A3', 'A4')
    .action((target, options) => runCommandSafely(() => openCommand(target, options))),
);

program
  .command('setup')
  .description('Configure default open behavior for non-technical users')
  .option('--profile <mode>', 'use profile: human|agent', 'human')
  .option('--json', 'json output')
  .option('--default-open <mode>', 'default open mode: web|word|pdf|ppt')
  .option('--theme <name>', 'default theme for web rendering')
  .option('--reset', 'reset to defaults')
  .action((options) => runCommandSafely(() => setupCommand(options)));

program
  .command('doctor')
  .description('Check runtime dependencies')
  .option('--profile <mode>', 'use profile: human|agent', 'human')
  .option('--json', 'json output')
  .action((options) => runCommandSafely(() => doctorCommand(options)));

program
  .command('clean')
  .description('Clean old temporary outputs')
  .option('--profile <mode>', 'use profile: human|agent', 'human')
  .option('--out-dir <dir>', 'output directory root')
  .option('--json', 'json output')
  .option('--days <days>', 'max age in days', '7')
  .action((options) => runCommandSafely(() => cleanCommand(options)));

program
  .command('mcp')
  .description('Start MCP server on stdio')
  .action(() => runCommandSafely(() => mcpStubCommand()));

await program.parseAsync(process.argv);
