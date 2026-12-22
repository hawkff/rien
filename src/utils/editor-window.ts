// What the editor windows (proxy exits, cookies) share: finding and making
// elements, their wording, and the text editor
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Compartment, type Extension } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { Vim, vim } from '@replit/codemirror-vim';

export const get = <T extends HTMLElement>(id: string, type: new () => T) => {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`No #${id}`);
  return element;
};

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => {
  const element = document.createElement(tag);
  Object.assign(element, props);
  element.append(...children);
  return element;
};

/** Fills in a raw translation's {{names}}; Rien sends them raw */
export const wording =
  (words: Record<string, string>) =>
  (key: string, values: Record<string, string | number> = {}) =>
    (words[key] ?? key).replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(values[name] ?? ''),
    );

const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      color: 'var(--text)',
      backgroundColor: 'var(--panel)',
    },
    '.cm-scroller': {
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: '13px',
    },
    '.cm-content': { caretColor: 'var(--text)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)' },
    '.cm-gutters': {
      color: 'var(--faint)',
      backgroundColor: 'var(--panel)',
      border: 'none',
    },
    '.cm-activeLine': { backgroundColor: 'rgb(255 255 255 / 5%)' },
    '.cm-activeLineGutter': {
      color: 'var(--text)',
      backgroundColor: 'transparent',
    },
    '.cm-panels': {
      color: 'var(--text)',
      backgroundColor: 'var(--page)',
      borderTop: '1px solid var(--line)',
    },
    '.cm-vim-panel input': { color: 'var(--text)' },
  },
  { dark: true },
);

/**
 * The window's text editor, in #text, with Vim keys behind its #vim checkbox.
 * The window is a dialog: Mod-Enter and Vim's :w submit it, :q closes it.
 */
export const textEditor = ({
  name,
  say,
  submit,
  close,
  changed,
  extensions,
}: {
  name: string;
  say: ReturnType<typeof wording>;
  submit: () => void;
  close: () => void;
  changed: () => void;
  extensions: Extension[];
}) => {
  Vim.defineEx('write', 'w', submit);
  Vim.defineEx('wq', 'wq', submit);
  Vim.defineEx('xit', 'x', submit);
  Vim.defineEx('quit', 'q', close);

  const vimMode = new Compartment();
  const editor = new EditorView({
    parent: get('text', HTMLDivElement),
    extensions: [
      vimMode.of([]),
      // Ahead of the default keys, where Mod-Enter adds a line
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            submit();
            return true;
          },
        },
      ]),
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      drawSelection(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      ...extensions,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) changed();
      }),
      editorTheme,
    ],
  });

  const vimBox = get('vim', HTMLInputElement);
  const setVim = (on: boolean) => {
    vimBox.checked = on;
    localStorage.setItem(`${name}-vim`, on ? 'on' : '');
    editor.dispatch({
      effects: vimMode.reconfigure(on ? vim({ status: true }) : []),
    });
    get('help', HTMLParagraphElement).textContent = on
      ? `${say('text-help')} ${say('vim-help')}`
      : say('text-help');
  };
  vimBox.addEventListener('change', () => {
    setVim(vimBox.checked);
    editor.focus();
  });
  setVim(localStorage.getItem(`${name}-vim`) === 'on');
  return editor;
};
