import { FONT } from '../view/style';

const CSS = `
details.privacy {
  position: fixed; left: calc(10px + env(safe-area-inset-left));
  bottom: calc(10px + env(safe-area-inset-bottom)); max-width: min(300px, calc(100vw - 20px));
  color: #9fb0ff; font: 12px/1.5 ${FONT};
  touch-action: manipulation;
}
details.privacy[hidden] { display: none; }
details.privacy summary { padding: 8px 4px; cursor: pointer; list-style: none; }
details.privacy summary::-webkit-details-marker { display: none; }
details.privacy[open] {
  z-index: 1; padding: 4px 12px; background: #05050af2; border: 1px solid #6080ff;
  border-radius: 8px;
}
details.privacy p { margin: 0 0 8px; color: #fff; }
`;

/** The title screen's note on what the game counts. */
export class PrivacyNote {
  private readonly root = document.createElement('details');

  constructor() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    const summary = document.createElement('summary');
    summary.textContent = 'Privacy';
    const text = document.createElement('p');
    text.textContent =
      'This game records visits, runs, scores and play time, with a random ID saved in your ' +
      'browser, your IP address, and the rough location and network it belongs to. The IP ' +
      "address is deleted after 90 days. Only the game's owner sees this. It asks for no name " +
      'or email, and has no ads or trackers from other companies.';
    this.root.className = 'privacy';
    this.root.hidden = true;
    this.root.append(summary, text);
    document.body.append(this.root);
  }

  show(shown: boolean): void {
    this.root.hidden = !shown;
    if (!shown) this.root.open = false;
  }
}
