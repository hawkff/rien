import { existsSync, readdirSync } from 'node:fs';
import { parse, resolve } from 'node:path';

// HACK: DO NOT USE @ ALIAS IN THIS FILE, IT WILL CAUSE PROBLEMS
import { Platform } from '../src/types/plugins';

const folder = resolve('src/plugins');

// A plugin is a file, or a folder with an index file
const plugins = () =>
  readdirSync(folder, { withFileTypes: true })
    .filter(({ name }) => name !== 'utils')
    // Not what macOS leaves behind: .DS_Store, ._name.ts
    .filter((entry) =>
      entry.isFile() ? /^[^.].*\.tsx?$/.test(entry.name) : !entry.name.startsWith('.'),
    )
    .map((entry) => {
      const path = `${folder}/${entry.name}`;
      if (entry.isFile()) return { id: parse(entry.name).name, path };
      const index = ['index.ts', 'index.tsx'].find((file) =>
        existsSync(`${path}/${file}`),
      );
      if (!index) throw new Error(`No index file in ${path}`);
      return { id: entry.name, path: `${path}/${index}` };
    })
    .sort((a, b) => (a.path < b.path ? -1 : 1));

export const pluginVirtualModuleGenerator = (
  mode: 'main' | 'preload' | 'renderer',
) => {
  const all = plugins();
  const entries = (value: (plugin: (typeof all)[number], at: number) => string) =>
    all.map((plugin, at) => `  "${plugin.id}": ${value(plugin, at)},`).join('\n');

  const head = `${mode === 'renderer' ? '' : "import is from 'electron-is';\nglobalThis.electronIs = is;\n"}
const supportsPlatform = ({ platform }) => {
  if (typeof platform !== 'number') return true;
  const is = globalThis.electronIs;
  if (is.windows()) return (platform & ${Platform.Windows}) !== 0;
  if (is.macOS()) return (platform & ${Platform.macOS}) !== 0;
  if (is.linux()) return (platform & ${Platform.Linux}) !== 0;
  if (is.freebsd()) return (platform & ${Platform.Freebsd}) !== 0;
  return false;
};
`;

  // For the page each plugin becomes its own chunk, which is only injected when
  // the plugin is enabled
  if (mode === 'renderer') {
    return `${head}
const loaders = {
${entries(({ path }) => `() => import('${path}')`)}
};
export const rendererPluginIds = Object.keys(loaders);
export const rendererPlugin = async (id) => {
  if (!Object.hasOwn(loaders, id)) return undefined;
  const plugin = (await loaders[id]()).default;
  return plugin.renderer && supportsPlatform(plugin) ? plugin : undefined;
};
`;
  }

  // The preload script can't import at run time
  const preload = mode === 'preload';
  const imports = preload
    ? all.map(({ path }, at) => `import * as plugin${at} from '${path}';`).join('\n')
    : '';
  return `${imports}
${head}
const loaders = {
${entries(({ path }, at) => (preload ? `() => plugin${at}` : `() => import('${path}')`))}
};
const load = (name, wanted) => {
  let loaded;
  return () => (loaded ??= Promise.all(
    Object.entries(loaders).map(async ([id, load]) => [id, (await load())[name]]),
  ).then((all) => Object.fromEntries(
    all.filter(([, plugin]) => wanted(plugin) && supportsPlatform(plugin)),
  )));
};
export const allPlugins = load('pluginStub', () => true);
export const ${mode}Plugins = load('default', (plugin) => plugin.${preload ? 'preload' : 'backend'});
${preload ? `export const pluginStubs = {\n${entries((_, at) => `plugin${at}.pluginStub`)}\n};` : ''}
`;
};
