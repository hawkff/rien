import { readFileSync } from 'node:fs';

import { parseSync, type PluginOption } from 'vite';

const contexts = ['backend', 'preload', 'renderer', 'menu'];

// Leaves in a plugin's definition only what the process it is built for runs,
// and adds `pluginStub`, the definition without the code of any process
export default (mode: 'backend' | 'preload' | 'renderer'): PluginOption => ({
  name: 'ytm-plugin-loader',
  load: {
    filter: {
      id: /(?:\/plugins\/[^/]+\/index\.(?:js|ts|jsx|tsx)|\/plugins\/[^/]+\.(?:js|ts|jsx|tsx))$/,
    },
    handler(id) {
      const code = readFileSync(id, 'utf8');
      const exported = parseSync(id, code).program.body.find(
        (node) => node.type === 'ExportDefaultDeclaration',
      )?.declaration;
      const definition =
        exported?.type === 'CallExpression' &&
        exported.callee.type === 'Identifier' &&
        exported.callee.name === 'createPlugin'
          ? exported.arguments[0]
          : exported;
      if (definition?.type !== 'ObjectExpression') return null;

      const withContexts = (kept: string[]) => {
        const properties = definition.properties.filter(
          (property) =>
            property.type !== 'Property' ||
            property.key.type !== 'Identifier' ||
            !contexts.includes(property.key.name) ||
            kept.includes(property.key.name),
        );
        return `{\n${properties.map(({ start, end }) => code.slice(start, end)).join(',\n')}\n}`;
      };
      const menu = mode === 'backend' ? ['menu'] : [];
      return `${code.slice(0, definition.start)}${withContexts([mode, ...menu])}${code.slice(definition.end)}
export const pluginStub = ${withContexts(menu)};
`;
    },
  },
});
