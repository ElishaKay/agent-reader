import { promises as fs } from 'node:fs';
import path from 'node:path';
import * as z from 'zod/v4';
import { describe, expect, it } from 'vitest';
import { MCP_TOOL_SCHEMAS } from '../../src/mcp/toolSchemas.js';

function sorted(values) {
  return [...values].sort();
}

describe('openclaw schema consistency', () => {
  it('keeps core tool input schemas aligned with MCP zod schemas', async () => {
    const schemaPath = path.resolve('openclaw-skill/schema.json');
    const schemaDoc = JSON.parse(await fs.readFile(schemaPath, 'utf8'));
    const coreTools = ['render_markdown', 'export_document', 'create_slideshow', 'export_slideshow'];

    for (const toolName of coreTools) {
      const toolInSkill = schemaDoc.tools?.[toolName];
      expect(toolInSkill, `missing tool in schema.json: ${toolName}`).toBeTruthy();
      expect(toolInSkill.description).toBe(MCP_TOOL_SCHEMAS[toolName].description);

      const expectedJsonSchema = z.toJSONSchema(z.object(MCP_TOOL_SCHEMAS[toolName].inputSchema));
      const actualInput = toolInSkill.input || {};
      const expectedProperties = expectedJsonSchema.properties || {};
      const actualProperties = actualInput.properties || {};

      expect(sorted(Object.keys(actualProperties))).toEqual(sorted(Object.keys(expectedProperties)));
      expect(sorted(actualInput.required || [])).toEqual(sorted(expectedJsonSchema.required || []));

      for (const key of Object.keys(expectedProperties)) {
        const expectedProp = expectedProperties[key];
        const actualProp = actualProperties[key];
        expect(actualProp?.type, `${toolName}.${key} type mismatch`).toBe(expectedProp.type);
        if (Array.isArray(expectedProp.enum)) {
          expect(actualProp?.enum, `${toolName}.${key} enum mismatch`).toEqual(expectedProp.enum);
        }
        if (expectedProp.items && Array.isArray(expectedProp.items.enum)) {
          expect(actualProp?.items?.type, `${toolName}.${key} item type mismatch`).toBe(expectedProp.items.type);
          expect(actualProp?.items?.enum, `${toolName}.${key} item enum mismatch`).toEqual(expectedProp.items.enum);
        }
      }
    }
  });
});
