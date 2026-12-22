import { readdirSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const folder = resolve('src/i18n/resources');

export const i18nImporter = (mode?: 'renderer') => {
  // The page gets its languages from the preload script, so the translations
  // stay out of the page's code.
  if (mode === 'renderer') {
    return 'export const languageResource = (name) => window.getLanguageResource(name);\n';
  }

  const languages = readdirSync(folder)
    .filter((file) => /^[^.].*\.json$/.test(file))
    .sort()
    .map((file) => ({ code: basename(file, '.json'), path: `${folder}/${file}` }));
  const names = languages.map(({ code, path }) => {
    const { language } = JSON.parse(readFileSync(path, 'utf8')) as {
      language?: { 'name'?: string; 'local-name'?: string };
    };
    return [
      code,
      `${language?.name ?? 'Unknown'} (${language?.['local-name'] ?? 'Unknown'})`,
    ];
  });

  // Loads a single language, so a process only holds the ones it uses
  return `const loaders = {
${languages.map(({ code, path }) => `  "${code}": () => import('${path}'),`).join('\n')}
};
export const languageResource = async (name) =>
  Object.hasOwn(loaders, name) ? (await loaders[name]()).default : undefined;
export const languageNames = ${JSON.stringify(Object.fromEntries(names))};
`;
};
