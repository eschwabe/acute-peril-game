import { CODE_LENGTH, parseCode } from './net/protocol';

const CSS = `
.lobby {
  position: fixed; inset: 0; margin: auto; width: min(320px, calc(100vw - 32px));
  height: fit-content; box-sizing: border-box; padding: 24px; text-align: center;
  color: #fff; background: #05050af2; border: 2px solid #6080ff; border-radius: 12px;
  font: 16px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  touch-action: manipulation;
}
.lobby[hidden] { display: none; }
.lobby h1 { margin: 0 0 12px; font-size: 22px; color: #ffe14d; }
.lobby p { margin: 12px 0; }
.lobby .problem { color: #ff8a9c; }
.lobby .code { font-size: 40px; font-weight: bold; letter-spacing: 8px; margin: 8px -8px 8px 0; }
.lobby button, .lobby input {
  box-sizing: border-box; width: 100%; min-height: 48px; margin-top: 12px; border-radius: 8px;
  font: inherit; color: #fff; background: #10122a; border: 2px solid #6080ff;
}
.lobby button { cursor: pointer; }
.lobby button.main { background: #ffe14d; border-color: #ffe14d; color: #05050a; font-weight: bold; }
.lobby input {
  text-align: center; text-transform: uppercase; letter-spacing: 4px;
  -webkit-user-select: text; user-select: text;
}
@media (max-height: 420px) {
  .lobby { padding: 12px 24px; }
  .lobby p { margin: 6px 0; }
  .lobby button, .lobby input { min-height: 40px; margin-top: 8px; }
}
button.invite {
  position: fixed; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom)); translate: -50%;
  height: 44px; padding: 0 20px; border-radius: 22px; cursor: pointer; touch-action: manipulation;
  font: 16px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  color: #fff; background: #10122acc; border: 2px solid #6080ff;
}
button.invite[hidden] { display: none; }
.lobby input::placeholder { text-transform: none; letter-spacing: 0; color: #9fb0ff; }
`;

interface Actions {
  /** The panel is about to cover the title screen. */
  open(): void;
  host(): void;
  join(code: string): void;
  /** Give up on a room. */
  cancel(): void;
  /** Go back to the title screen. */
  back(): void;
}

/** Room at the bottom of the title screen for the button that opens the panel. */
export const INVITE_HEIGHT = 64;

/** The panel for starting or joining a room. Plain HTML, so phones offer a keyboard. */
export class Lobby {
  private readonly root = document.createElement('div');
  private readonly invite: HTMLButtonElement;

  constructor(private readonly actions: Actions) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    this.root.className = 'lobby';
    this.root.hidden = true;
    this.invite = button('Play with a friend', () => this.showStart());
    this.invite.className = 'invite';
    this.invite.hidden = true;
    document.body.append(this.root, this.invite);
  }

  /** Show or hide the title screen's button. */
  offer(shown: boolean): void {
    this.invite.hidden = !shown;
  }

  showStart(problem = ''): void {
    this.actions.open();
    const input = document.createElement('input');
    input.placeholder = 'Room code';
    input.setAttribute('aria-label', 'Room code');
    input.maxLength = CODE_LENGTH;
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    const join = () => this.join(input.value);
    input.onkeydown = (e) => {
      if (e.key === 'Enter') join();
    };
    this.show(
      heading('Play together'),
      ...(problem ? [paragraph(problem, 'problem')] : []),
      button('Start a room', () => this.actions.host(), true),
      paragraph('or join a friend'),
      input,
      button('Join', join),
      button('Back', () => this.actions.back()),
    );
  }

  /** Join with a typed or linked code, or say what is wrong with it. */
  join(text: string): void {
    const code = parseCode(text);
    if (code) this.actions.join(code);
    else this.showStart(`A room code has ${CODE_LENGTH} letters and numbers.`);
  }

  showConnecting(): void {
    this.show(
      heading('Connecting...'),
      button('Cancel', () => this.actions.cancel()),
    );
  }

  showWaiting(code: string, note = ''): void {
    const link = new URL(location.href);
    link.search = `?room=${code}`;
    link.hash = '';
    const share = button('Copy link', () => void this.copy(share, link.href), true);
    this.show(
      heading('Your room is ready'),
      ...(note ? [paragraph(note, 'problem')] : []),
      paragraph('Send the link to a friend, or tell them this code:'),
      paragraph(code, 'code'),
      share,
      button('Cancel', () => this.actions.cancel()),
    );
  }

  hide(): void {
    this.root.hidden = true;
    // Leave a typing phone's keyboard, so it doesn't cover the arena.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private async copy(share: HTMLButtonElement, href: string): Promise<void> {
    share.textContent = (await copyText(href)) ? 'Copied' : 'Copy failed, use the code';
  }

  private show(...content: HTMLElement[]): void {
    this.root.replaceChildren(...content);
    this.root.hidden = false;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Browsers only offer the clipboard on https pages, which a game served
    // from a computer on the same Wi-Fi isn't. The old way still works there.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0;-webkit-user-select:text;user-select:text';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

function heading(text: string): HTMLElement {
  const h = document.createElement('h1');
  h.textContent = text;
  return h;
}

function paragraph(text: string, className = ''): HTMLElement {
  const p = document.createElement('p');
  p.textContent = text;
  p.className = className;
  return p;
}

function button(text: string, action: () => void, main = false): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.className = main ? 'main' : '';
  b.onclick = action;
  return b;
}
