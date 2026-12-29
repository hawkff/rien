import { get, h, wording } from '../utils/editor-elements';

type Profile = { id: string; name: string; current: boolean; route: string };
type Result =
  | 'invalid-name'
  | 'duplicate'
  | 'invalid-proxy'
  | 'unavailable'
  | 'failed'
  | null;

declare global {
  interface Window {
    profiles: {
      load: () => Promise<{
        profiles: Profile[];
        text: Record<string, string>;
      }>;
      create: (name: string, proxy: string) => Promise<Result>;
      rename: (name: string) => Promise<Result>;
      open: (id: string) => Promise<Result>;
    };
  }
}

const browse = get('browse', HTMLElement);
const list = get('list', HTMLUListElement);
const newButton = get('new', HTMLButtonElement);
const edit = get('edit', HTMLFormElement);
const heading = get('heading', HTMLHeadingElement);
const nameInput = get('name', HTMLInputElement);
const proxyField = get('proxy-field', HTMLDivElement);
const proxy = get('proxy', HTMLInputElement);
const cancel = get('cancel', HTMLButtonElement);
const save = get('save', HTMLButtonElement);
const statusLine = get('status', HTMLParagraphElement);

let say = wording({ 'load-failed': 'Could not load profiles.' });
let revision = 0;

const showForm = (current?: Profile) => {
  statusLine.textContent = '';
  browse.hidden = true;
  edit.hidden = false;
  heading.textContent = say(current ? 'rename-title' : 'new');
  save.textContent = say(current ? 'save' : 'create');
  proxyField.hidden = Boolean(current);
  nameInput.value = current?.name ?? '';
  nameInput.focus();
  nameInput.select();
};

const showList = () => {
  edit.reset();
  edit.hidden = true;
  browse.hidden = false;
  statusLine.textContent = '';
  const rename = list.querySelector<HTMLButtonElement>('[name="rename"]');
  (proxyField.hidden && rename ? rename : newButton).focus();
};

const act = async (open?: Profile) => {
  if (document.body.inert) return;
  const focus = document.activeElement;
  const rename = !open && proxyField.hidden;
  const name = nameInput.value.trim();
  document.body.inert = true;
  revision++;
  statusLine.textContent = '';
  let error: Result;
  try {
    if (open) error = await window.profiles.open(open.id);
    else if (!name) error = 'invalid-name';
    else if (rename) error = await window.profiles.rename(name);
    else error = await window.profiles.create(name, proxy.value.trim());
  } catch {
    error = open ? 'unavailable' : 'failed';
  }
  document.body.inert = false;
  if (error === 'unavailable') {
    if (!open) showList();
    await refresh();
    statusLine.textContent = say(open ? 'unavailable' : 'saved-not-opened');
  } else if (error) {
    statusLine.textContent = say(error);
    if (error === 'invalid-proxy') proxy.focus();
    else if (error === 'invalid-name' || error === 'duplicate') {
      nameInput.focus();
    } else if (focus instanceof HTMLElement) focus.focus();
  } else if (rename) {
    showList();
    await refresh();
  } else {
    window.close();
  }
};

const row = (profile: Profile) => {
  const { current, name, id } = profile;
  const action = current ? 'rename' : 'open';
  const label = h(
    'div',
    { className: 'grow' },
    h('bdi', { textContent: name }),
  );
  label.append(
    h('small', {
      className: current ? 'current' : '',
      textContent: current
        ? `${say('current')} · ${say(profile.route)}`
        : say(profile.route),
    }),
  );
  return h(
    'li',
    {},
    label,
    h('button', {
      type: 'button',
      name: action,
      value: id,
      disabled: !current && profile.route === 'unavailable',
      textContent: say(action),
      ariaLabel: `${say(action)}: ${name}`,
      onclick: () => (current ? showForm(profile) : act(profile)),
    }),
  );
};

const refresh = async () => {
  if (document.body.inert) return;
  // An older focus refresh must not overwrite a later rename.
  const request = ++revision;
  try {
    const { profiles, text } = await window.profiles.load();
    if (request !== revision) return;
    say = wording(text);
    document.title = say('title');
    get('title', HTMLHeadingElement).textContent = say('title');
    get('intro', HTMLParagraphElement).textContent = say('intro');
    newButton.textContent = say('new');
    get('name-label', HTMLLabelElement).textContent = say('name');
    get('proxy-label', HTMLLabelElement).textContent = say('proxy');
    get('help', HTMLParagraphElement).textContent = say('proxy-help');
    cancel.textContent = say('cancel');

    const first = browse.hidden && edit.hidden;
    const focus = document.activeElement;
    list.replaceChildren(...profiles.map(row));
    if (!edit.hidden) return;
    browse.hidden = false;
    statusLine.textContent = '';
    if (first) newButton.focus();
    else if (focus instanceof HTMLButtonElement && focus !== newButton) {
      const buttons = [...list.querySelectorAll('button')];
      const same = buttons.find((button) => button.value === focus.value);
      (same ?? newButton).focus();
    }
  } catch {
    if (request === revision) statusLine.textContent = say('load-failed');
  }
};

newButton.addEventListener('click', () => showForm());
cancel.addEventListener('click', showList);
edit.addEventListener('submit', (event) => {
  event.preventDefault();
  act();
});
edit.addEventListener('input', () => {
  statusLine.textContent = '';
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.isComposing) window.close();
});
window.addEventListener('focus', refresh);
refresh();
