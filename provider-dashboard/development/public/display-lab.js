import {createGameDisplay} from '/sdk/game-display.mjs';

export async function mountDisplayLab(root, {api, configurations, operatorName}) {
  const form = root.querySelector('form'), select = form.elements.snapshot;
  const status = root.querySelector('[role=status]'), cards = root.querySelector('[data-display-cards]');
  for (const config of configurations) {
    const option = document.createElement('option');
    option.value = config.operator_id + '|' + config.version;
    option.textContent = operatorName(config.operator_id) + ' / v' + config.version + ' / ' + config.display.code;
    select.append(option);
  }
  let bindings = [], loadGeneration = 0;
  function render() {
    const amounts = Object.fromEntries(['balance','stake','win'].map(key => [key, form.elements[key].value]));
    // Calculate every display first; a bad field must never leave a partial or
    // stale balance in one of the five cards.
    const rows = bindings.map(({game, sdk}) => ({game, sdk, values:
      Object.entries(amounts).map(([key, amount]) => ({key, ...sdk.render(amount)}))}));
    const fragment = document.createDocumentFragment();
    for (const {game, sdk, values} of rows) {
      const card = document.createElement('article'); card.className = 'display-game-card'; card.dataset.gameId = game.game_id;
      const heading = document.createElement('h2'); heading.textContent = game.title;
      const badge = document.createElement('span'); badge.className = 'small-tag'; badge.textContent = 'SAMPLE DISPLAY';
      card.append(badge, heading);
      for (const value of values) {
        const row = document.createElement('div'); row.className = 'display-amount';
        const label = document.createElement('span'); label.textContent = {balance:'Balance',stake:'Selected stake',win:'Settled win'}[value.key];
        const amount = document.createElement('strong'); amount.dataset.amount = value.key; amount.textContent = value.display_text;
        const original = document.createElement('small'); original.textContent = value.transaction_minor + ' ' + value.transaction_code + ' minor units';
        row.append(label, amount, original); card.append(row);
      }
      const version = document.createElement('p'); version.className = 'tiny'; version.textContent = 'Snapshot v' + sdk.snapshot.currency_display.version + ' · ' + sdk.snapshot.currency_display.rounding;
      card.append(version); fragment.append(card);
    }
    cards.replaceChildren(fragment);
    status.textContent = 'Five sample displays updated. Original transaction amounts are unchanged.';
    status.dataset.state = 'ready';
  }
  async function load() {
    const generation = ++loadGeneration;
    const [operator, version] = select.value.split('|');
    const query = operator ? '?operator_id=' + encodeURIComponent(operator) + '&currency_version=' + encodeURIComponent(version) : '';
    bindings = [];
    try {
      const data = await api('/api/commercial-v2/game-display-samples' + query);
      if (!root.isConnected || generation !== loadGeneration) return;
      if (data.data_source !== 'development_display_fixture' || data.live_game_launch !== false) throw Error('Unexpected preview source.');
      bindings = data.games.map(game => ({game, sdk: createGameDisplay(game.session, {gameId: game.game_id})}));
      render();
    } catch (error) {
      if (root.isConnected && generation === loadGeneration) showError(error);
    }
  }
  const showError = error => {
    cards.replaceChildren();
    status.textContent = error.message;
    status.dataset.state = 'error';
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!bindings.length) return;
    try { render(); } catch (error) { showError(error); }
  });
  select.addEventListener('change', async () => {
    cards.replaceChildren(); status.textContent = 'Loading selected sample snapshot…';
    try { await load(); } catch (error) { showError(error); }
  });
  try { await load(); } catch (error) { showError(error); }
}
