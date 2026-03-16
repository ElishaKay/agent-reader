import * as z from 'zod/v4';

export const MCP_TOOL_SCHEMAS = {
  render_markdown: {
    description: 'Render markdown text into styled HTML',
    inputSchema: {
      content: z.string().describe('Markdown source content'),
      source_path: z.string().optional().describe('Source markdown path for relative images'),
      theme: z.string().optional().describe('Theme name'),
      auto_open: z.boolean().optional().describe('Open output automatically (ignored in MCP)'),
      pre_export: z
        .array(z.enum(['pdf', 'docx']))
        .optional()
        .describe('Pre-generate export files alongside HTML. Defaults to ["pdf"] at runtime when return_content is not set.'),
      return_content: z.boolean().optional().describe('Return inline HTML content directly'),
    },
  },
  export_document: {
    description: 'Export markdown text into PDF or DOCX',
    inputSchema: {
      content: z.string().describe('Markdown source content'),
      source_path: z.string().optional().describe('Source markdown path for relative images'),
      format: z.enum(['pdf', 'docx']).describe('Export format'),
      return_content: z.boolean().optional().describe('Return file bytes as base64'),
    },
  },
  create_slideshow: {
    description: 'Create slideshow HTML from an image directory',
    inputSchema: {
      image_dir: z.string().describe('Absolute or relative image directory path'),
      auto_play: z.number().optional().describe('Autoplay interval in seconds'),
      auto_open: z.boolean().optional().describe('Open output automatically (ignored in MCP)'),
      return_content: z.boolean().optional().describe('Return inline HTML content directly'),
    },
  },
  export_slideshow: {
    description: 'Export slideshow from an image directory into HTML or PDF',
    inputSchema: {
      image_dir: z.string().describe('Absolute or relative image directory path'),
      format: z.enum(['html', 'pdf']).optional().describe('Export format, default pdf'),
      auto_play: z.number().optional().describe('Autoplay interval in seconds'),
      return_content: z.boolean().optional().describe('Return file content directly'),
    },
  },
  open_file: {
    description: 'Open a local file/path using user preference or explicit mode: web/word/pdf/ppt',
    inputSchema: {
      file_path: z.string().describe('File path or image directory path'),
      open_as: z.string().optional().describe('auto|web|word|pdf|ppt'),
      theme: z.string().optional().describe('theme for web rendering'),
      auto_play: z.number().optional().describe('auto play seconds for ppt mode'),
      return_content: z.boolean().optional().describe('return generated content directly'),
    },
  },
  configure_user_preferences: {
    description: 'Set default open behavior for novice users',
    inputSchema: {
      default_open_mode: z.string().optional().describe('web|word|pdf|ppt'),
      default_theme: z.string().optional().describe('default web theme'),
    },
  },
  get_user_preferences: {
    description: 'Read current user preferences for open behavior',
    inputSchema: {},
  },
};
