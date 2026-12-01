'use strict';

const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const DEFAULT_ROLES = [
  {id:'owner',label:'Owner',description:'Manage sample operators, game settings and review workflows.',mark:'O'},
  {id:'operator',label:'Operator',description:'Manage sample operations and prepare release requests.',mark:'OP'},
  {id:'approver',label:'Approver',description:'Review requests and simulate independent approval.',mark:'AP'},
  {id:'auditor',label:'Auditor',description:'Explore sample sessions, activity and reports with read access.',mark:'AU'}
];
const ROUTES = {overview:'Overview',games:'Games',operators:'Operators',ledger:'Sessions & Ledger',releases:'Releases',finance:'Finance & Billing',commercial:'Commercial V2',displayLab:'Game Display Lab',identityV2:'Operators & Identity V2',policyV2:'Billing Policies V2',usageV2:'Usage & Reconciliation',analyticsV2:'Usage Analytics V2',financeV2:'Finance Rehearsal V2',developerV2:'Developer Portal V2',staff:'Staff Roles'};
const PERMISSION_GROUPS = [
  ['View sample reports',null],['Manage operators','operators:write'],['Manage game settings','games:write'],
  ['Request & validate releases','release:request'],['Approve & reject releases','release:approve'],['Manage demo billing','finance:manage'],['Issue demo invoices','finance:issue'],['Reset sample workspace','workspace:reset']
];
const state = {csrf:null,identity:null,data:null,roles:DEFAULT_ROLES,page:'overview',busy:false,ready:false,expiresAt:null,filter:{operator:'',game:''}};
let toastTimer;
let expiryRefresh;

const formatCount = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('en-US') : '0';
const titleCase = value => String(value || '').replace(/[_:.\-]+/g,' ').replace(/\b\w/g, char => char.toUpperCase());
const roleLabel = role => state.roles.find(item => item.id === role)?.label || titleCase(role);
const can = permission => state.identity?.kind === 'development' && state.identity.permissions?.includes(permission);
const gameName = id => state.data?.games.find(game => game.id === id)?.name || id;
const operatorName = id => state.data?.operators.find(operator => operator.id === id)?.name || id;
const isOwnRequest = request => [state.identity?.role,state.identity?.id,state.identity?.persona_id].filter(Boolean).includes(request.requested_by);

function dateLabel(value,short = false) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return '—';
  return date.toLocaleString('en-GB',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',...(short ? {} : {hour:'2-digit',minute:'2-digit'})}) + (short ? '' : ' WIB');
}

function tag(value,label = value) {
  const kind = ['enabled','active','settled','approved','available','matched'].includes(value) ? 'good' : ['requested','validated','pending','maintenance'].includes(value) ? 'warn' : ['rejected','disabled'].includes(value) ? 'bad' : ['cancelled','read_only','off'].includes(value) ? 'off' : '';
  return `<span class="tag ${kind}">${escapeHTML(titleCase(label))}</span>`;
}

function button(label,attributes = '',variant = 'secondary',disabled = false) {
  return `<button type="button" class="button button-${variant}" ${attributes}${disabled ? ' disabled' : ''}>${label}</button>`;
}

function notice(message,error = false) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('error',error);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; },6500);
}

async function api(path,{method = 'GET',body} = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),15000);
  try {
    const response = await fetch(path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'Accept':'application/json',...(body === undefined ? {} : {'Content-Type':'application/json'}),...(state.csrf ? {'X-CSRF-Token':state.csrf} : {})},...(body === undefined ? {} : {body:JSON.stringify(body)})});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401 && state.identity) {
        state.identity = null; state.data = null; state.csrf = null;
        showLogin('Your development session ended. Choose a role to start again.');
        clearTimeout(expiryRefresh);
        expiryRefresh = setTimeout(() => loadSession(),0);
      }
      throw new Error(data.message || titleCase(data.error) || `Request failed (${response.status}). Please try again.`);
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The workspace took too long to respond. Please try again.');
    if (error instanceof TypeError) throw new Error('Could not reach the workspace. Check your connection and try again.');
    throw error;
  } finally { clearTimeout(timeout); }
}

const post = (path,body = {}) => api(path,{method:'POST',body});
const patch = (path,body) => api(path,{method:'PATCH',body});

function setBusy(busy) {
  state.busy = busy;
  document.querySelectorAll('[data-login-role]').forEach(element => { element.disabled = busy || !state.ready; });
  $('role-switch').disabled = busy;
  $('logout-button').disabled = busy;
  $('role-cards').setAttribute('aria-busy',String(busy || !state.ready));
}

function setLoginFeedback(message,error = false) {
  $('login-feedback').textContent = message;
  $('login-feedback').classList.toggle('error',error);
}

function renderRoleCards() {
  $('role-cards').innerHTML = state.roles.map((role,index) => {
    const fallback = DEFAULT_ROLES.find(item => item.id === role.id);
    return `<article class="role-card" data-role="${escapeHTML(role.id)}"><div class="role-card-top"><span class="role-mark" aria-hidden="true">${escapeHTML(fallback?.mark || role.id.slice(0,2).toUpperCase())}</span><span class="role-number">0${index + 1}</span></div><h3>${escapeHTML(role.label)}</h3><p>${escapeHTML(role.description || fallback?.description)}</p>${button(`<span>Sign In as ${escapeHTML(role.label)}</span><span aria-hidden="true">↗</span>`,`data-login-role="${escapeHTML(role.id)}"`,'primary',!state.ready || state.busy)}</article>`;
  }).join('');
}

function showLogin(message = 'Choose a role to enter your sample workspace.') {
  $('app-shell').hidden = true;
  $('login-screen').hidden = false;
  document.querySelector('.skip-link').setAttribute('href','#main-content');
  if ($('workspace-dialog').open) $('workspace-dialog').close();
  renderRoleCards();
  setLoginFeedback(message);
  document.title = 'XDPLAY — Development Workspace';
}

function acceptSession(session) {
  if (session.development !== true) throw new Error('This page requires the isolated development service.');
  state.csrf = session.csrf || null;
  if (Array.isArray(session.roles)) {
    state.roles = DEFAULT_ROLES.map(fallback => {
      const supplied = session.roles.find(role => role.id === fallback.id);
      return supplied ? {...fallback,...supplied} : fallback;
    });
  }
  state.identity = session.authenticated ? session.identity : null;
  state.expiresAt = session.expires_at || null;
  state.ready = Boolean(state.csrf);
  if (state.identity && state.identity.kind !== 'development') throw new Error('This workspace accepts development personas only.');
}

async function loadSession() {
  state.ready = false;
  setBusy(true);
  $('retry-session').hidden = true;
  try {
    const session = await api('/api/session');
    acceptSession(session);
    if (!state.ready) throw new Error('Could not prepare a sign-in session. Please try again.');
    if (state.identity) await loadWorkspace();
    else showLogin();
  } catch (error) {
    state.identity = null;
    showLogin();
    setLoginFeedback(error.message,true);
    $('retry-session').hidden = false;
  } finally { setBusy(false); }
}

function renderShell() {
  $('login-screen').hidden = true;
  $('app-shell').hidden = false;
  document.querySelector('.skip-link').setAttribute('href','#page-content');
  $('workspace-nav').innerHTML = Object.entries(ROUTES).map(([route,label],index) => `<button type="button" class="nav-link${route === state.page ? ' active' : ''}" data-route="${route}" ${route === state.page ? 'aria-current="page"' : ''}><span class="nav-marker" aria-hidden="true">0${index + 1}</span><span>${escapeHTML(label)}</span></button>`).join('');
  $('role-switch').innerHTML = state.roles.map(role => `<option value="${escapeHTML(role.id)}"${role.id === state.identity.role ? ' selected' : ''}>${escapeHTML(role.label)} · Switch role</option>`).join('');
  $('session-expiry').textContent = state.expiresAt ? 'Session until ' + dateLabel(state.expiresAt) : '';
  $('updated-at').textContent = 'Updated ' + dateLabel(state.data.updated_at);
}

async function loadWorkspace() {
  const data = await api('/api/bootstrap');
  if (data.development !== true || data.identity?.kind !== 'development') throw new Error('Development workspace data could not be verified.');
  state.data = data;
  state.identity = data.identity;
  state.page = ROUTES[location.hash.slice(1)] ? location.hash.slice(1) : state.page;
  if (!ROUTES[state.page]) state.page = 'overview';
  renderShell();
  renderPage();
}

function pageHeading(title,description,actions = '') {
  return `<div class="page-heading"><div><span class="eyebrow">${escapeHTML(roleLabel(state.identity.role).toUpperCase())} / DEVELOPMENT WORKSPACE</span><h1>${title}</h1><p>${description}</p></div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
}

function sampleBanner(extra = '') {
  return `<div class="sample-banner"><span class="banner-symbol" aria-hidden="true">◇</span><div><strong>Development / Sample data.</strong> ${extra || 'Explore this role with your own sample workspace. Changes stay here, and switching roles keeps your sample workflow.'}</div></div>`;
}

function empty(message) { return `<div class="empty-state">${escapeHTML(message)}</div>`; }

function auditList(items) {
  if (!items.length) return empty('Your sample activity will appear here.');
  return `<ul class="audit-list">${items.map(item => `<li><span class="audit-dot" aria-hidden="true"></span><div class="audit-copy">${escapeHTML(titleCase(item.event))}<small>${escapeHTML(titleCase(item.actor))}</small></div><time>${escapeHTML(dateLabel(item.created_at))}</time></li>`).join('')}</ul>`;
}

function metric(label,value,note) { return `<article class="metric"><span class="metric-label">${label}</span><strong class="metric-value">${formatCount(value)}</strong><span class="metric-note">${note}</span></article>`; }

function overviewPage() {
  const summary = state.data.summary;
  const actions = button('Refresh','data-action="refresh"') + (can('workspace:reset') ? button('Reset sample data','data-action="reset"','quiet') : '');
  return pageHeading('YOUR <em>WORKSPACE.</em>','Explore the provider dashboard, test sample operations, and review each role’s perspective.',actions) + sampleBanner() +
    `<div class="metrics">${metric('Sample operators',summary.operators,'Isolated operator profiles')}${metric('Configured games',summary.games,'UI fixtures only')}${metric('Sample sessions',summary.sessions,'Virtual activity records')}${metric('Pending releases',summary.pending_releases,'Review simulation')}</div>` +
    `<div class="grid-two"><section class="panel"><div class="panel-header"><h2>YOUR ROLE</h2>${tag('development',roleLabel(state.identity.role))}</div><p>${escapeHTML(state.roles.find(role => role.id === state.identity.role)?.description || 'Explore this development persona.')}</p><ul class="permission-list">${PERMISSION_GROUPS.map(([label,permission]) => `<li><span>${label}</span>${tag(!permission || can(permission) ? 'available' : 'off',!permission || can(permission) ? 'Available' : 'View only')}</li>`).join('')}</ul></section><section class="panel"><div class="panel-header"><h2>TRY A WORKFLOW</h2><span class="small-tag">SIMULATION</span></div><div class="workflow-steps"><div class="workflow-step"><span>01</span><div><strong>Prepare as Operator</strong><small>Create a sample operator and request a release.</small></div></div><div class="workflow-step"><span>02</span><div><strong>Review as Approver</strong><small>Switch roles to approve a validated request.</small></div></div><div class="workflow-step"><span>03</span><div><strong>Inspect as Auditor</strong><small>Read the activity and sample ledger with no write access.</small></div></div></div>${button('Open releases <span aria-hidden="true">↗</span>','data-route="releases"','primary')}<p class="tiny space-top">Approval is simulated. Production activation is unavailable here.</p></section></div>` +
    `<div class="grid-two space-top"><section class="panel"><div class="panel-header"><h2>RECENT ACTIVITY</h2><span class="tiny">This workspace</span></div>${auditList(state.data.audit.slice(0,6))}</section><section class="panel"><div class="panel-header"><h2>ORIGINAL GAMES</h2>${button('View games','data-route="games"','quiet')}</div><ul class="permission-list">${state.data.games.map(game => `<li><span>${escapeHTML(game.name)}<br><small>${escapeHTML(game.version || 'Development fixture')}</small></span>${tag(game.maintenance ? 'maintenance' : 'available',game.maintenance ? 'Paused in sample' : 'Sample available')}</li>`).join('')}</ul><p class="tiny space-top">Game cards represent sample configuration. This workspace does not start live game sessions.</p></section></div>`;
}

function sampleSettingsTable(game) {
  const records=(state.data.game_settings||[]).filter(item=>item.game_id===game.id);
  if(!records.length)return '<p class="tiny">No assigned operators for this game.</p>';
  return '<div class="game-operator-list">'+records.map(item=>{
    const title=operatorName(item.operator_id);
    return '<div class="game-operator-row"><div><strong>'+escapeHTML(title)+'</strong><small>'+escapeHTML(item.min_bet.toLocaleString('en-US'))+'–'+escapeHTML(item.max_bet.toLocaleString('en-US'))+' VCOIN · Rev '+escapeHTML(item.revision)+'</small></div>'+tag(item.enabled&&!item.maintenance?'available':item.maintenance?'maintenance':'disabled',item.enabled&&!item.maintenance?'Enabled':item.maintenance?'Paused':'Disabled')+button('Settings','data-action="config-game" data-id="'+escapeHTML(game.id)+'" data-operator="'+escapeHTML(item.operator_id)+'"','secondary button-small',!can('games:write'))+'</div>';
  }).join('')+'</div>';
}
function gameSettingsDialog(gameId,operatorId) {
  const game=state.data.games.find(item=>item.id===gameId);
  const item=(state.data.game_settings||[]).find(record=>record.game_id===gameId&&record.operator_id===operatorId);
  if(!game||!item)return notice('No assigned operator settings found.',true);
  openDialog('GAME SETTINGS',`<p><strong>${escapeHTML(game.name)}</strong> · ${escapeHTML(operatorName(operatorId))}</p><p class="tiny">Development only. Limits are virtual VCOIN. RNG, RTP, live game math and engine deployment are locked.</p>
  <form id="game-settings-form">
  <input type="hidden" name="operator_id" value="${escapeHTML(operatorId)}">
  <input type="hidden" name="game_id" value="${escapeHTML(gameId)}">
  <input type="hidden" name="revision" value="${item.revision}">
  <div class="settings-fields">
   <label class="form-field">Minimum bet (VCOIN)<input name="min_bet" type="number" min="1" max="100000000" step="1" value="${item.min_bet}" required></label>
   <label class="form-field">Maximum bet (VCOIN)<input name="max_bet" type="number" min="1" max="100000000" step="1" value="${item.max_bet}" required></label>
  </div>
  <label class="settings-toggle"><input type="checkbox" name="enabled" ${item.enabled?'checked':''}>Enable for this operator</label>
  <label class="settings-toggle"><input type="checkbox" name="maintenance" ${item.maintenance?'checked':''}>Operator maintenance mode</label>
  <p class="tiny">Currency: VCOIN (fixed) · Game version: ${escapeHTML(game.version)} · Revision: ${item.revision}</p>
  <p class="form-error" id="form-error" role="alert"></p>
  <div class="dialog-footer">${button('Cancel','data-close-dialog','quiet')}<button class="button button-primary" type="submit">Save sample settings</button></div></form>`);
}
function gamesPage() {
  return pageHeading('GAME <em>WORKSPACE.</em>','Review the sample game catalog and explore maintenance controls for your selected role.') + sampleBanner('Game settings below apply to sample data. Live game engines are not connected.') +
    `<div class="grid-three">${state.data.games.map((game,index) => `<article class="game-card"><div class="game-cover ${game.id.includes('sky') ? 'skygate' : game.id.includes('mahjong') ? 'mahjong' : 'uno'}"><small>XDPLAY ORIGINAL / UI FIXTURE</small><span class="game-monogram" aria-hidden="true">0${index + 1}</span><h2>${escapeHTML(game.name)}</h2></div><div class="game-details"><div class="game-meta">${tag(game.maintenance ? 'maintenance' : 'available',game.maintenance ? 'Maintenance' : 'Available')}<span class="tiny">${escapeHTML(game.version || 'DEV')}</span></div><p>${escapeHTML(game.id)}<br>Sample configuration · No live gameplay</p>${sampleSettingsTable(game)}${button(game.maintenance ? 'Resume sample game' : 'Pause sample game',`data-action="maintenance" data-id="${escapeHTML(game.id)}" title="${can('games:write') ? 'Change this sample game setting' : 'Owner or Operator role required'}"`,'secondary',!can('games:write'))}</div></article>`).join('')}</div>` +
    (!can('games:write') ? '<p class="readonly-note">Your role can review game settings. Switch to Owner or Operator to edit the sample configuration.</p>' : '');
}

function table(headers,rows,label) {
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${escapeHTML(label)}"><table><thead><tr>${headers.map(header => `<th scope="col">${header}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function operatorsPage() {
  return pageHeading('OPERATOR <em>ACCESS.</em>','Create sample operator profiles and choose their game access.',can('operators:write') ? button('Add operator <span aria-hidden="true">+</span>','data-action="add-operator"','primary') : '') + sampleBanner('Operator profiles use virtual VCOIN in this development session. No usable API keys or wallet credentials are issued.') +
    table(['OPERATOR','ENVIRONMENT','GAME ACCESS','STATUS','ACTION'],state.data.operators.map(operator => `<tr><td><strong>${escapeHTML(operator.name)}</strong><small>${escapeHTML(operator.id)}</small></td><td>${tag('development','Development')}<small>${escapeHTML(operator.currency)} · Sample credits</small></td><td><div class="table-labels">${operator.games.map(id => `<span class="tag">${escapeHTML(gameName(id))}</span>`).join('')}</div></td><td>${tag(operator.status)}</td><td>${button(operator.status === 'enabled' ? 'Disable' : 'Enable',`data-action="operator-status" data-id="${escapeHTML(operator.id)}" title="${can('operators:write') ? 'Change sample operator status' : 'Owner or Operator role required'}"`,'secondary button-small',!can('operators:write'))}</td></tr>`),'Sample operators') +
    (!state.data.operators.length ? empty('No sample operators yet. Sign in as Owner or Operator to add one.') : '') +
    (!can('operators:write') ? '<p class="readonly-note">Read access for this role. Owner and Operator can manage sample operators.</p>' : '');
}

function ledgerPage() {
  const match = item => (!state.filter.operator || item.operator_id === state.filter.operator) && (!state.filter.game || item.game_id === state.filter.game || (!item.game_id && !state.filter.game));
  const sessions = state.data.sessions.filter(match);
  const transactions = state.data.transactions.filter(item => (!state.filter.operator || item.operator_id === state.filter.operator) && (!state.filter.game || item.game_id === state.filter.game || sessions.some(session => session.id === item.session_id)));
  return pageHeading('SESSION <em>LEDGER.</em>','Inspect sample sessions and virtual-credit activity. All roles can view these records.',button('Refresh','data-action="refresh"')) + sampleBanner('These are demonstration records, not verified gameplay outcomes or financial transactions.') +
    `<div class="filter-row"><label>Operator<select id="ledger-operator"><option value="">All operators</option>${state.data.operators.map(operator => `<option value="${escapeHTML(operator.id)}"${state.filter.operator === operator.id ? ' selected' : ''}>${escapeHTML(operator.name)}</option>`).join('')}</select></label><label>Game<select id="ledger-game"><option value="">All games</option>${state.data.games.map(game => `<option value="${escapeHTML(game.id)}"${state.filter.game === game.id ? ' selected' : ''}>${escapeHTML(game.name)}</option>`).join('')}</select></label>${button('Clear filters','data-action="clear-filters"','quiet')}</div>` +
    `<div class="section-title"><h2>SAMPLE SESSIONS</h2><span class="small-tag">${formatCount(sessions.length)} RECORDS</span></div>` +
    table(['SESSION','OPERATOR','GAME','STATUS','CREATED'],sessions.map(session => `<tr><td>${escapeHTML(session.id)}</td><td>${escapeHTML(operatorName(session.operator_id))}</td><td>${escapeHTML(gameName(session.game_id))}</td><td>${tag(session.status)}</td><td>${escapeHTML(dateLabel(session.created_at))}</td></tr>`),'Sample sessions') + (!sessions.length ? empty('No sample sessions match these filters.') : '') +
    `<div class="section-title"><h2>VIRTUAL CREDIT ACTIVITY</h2><span class="small-tag">SAMPLE DATA</span></div>` +
    table(['KIND','OPERATOR','AMOUNT','REFERENCE','CREATED'],transactions.map(transaction => `<tr><td>${tag(transaction.kind)}</td><td>${escapeHTML(operatorName(transaction.operator_id))}</td><td>${escapeHTML(transaction.amount_minor)} ${escapeHTML(transaction.currency || 'VCOIN')}<small>Sample minor units</small></td><td>${escapeHTML(transaction.reference || transaction.id)}</td><td>${escapeHTML(dateLabel(transaction.created_at))}</td></tr>`),'Sample credit activity') + (!transactions.length ? empty('No sample credit entries match these filters.') : '');
}

function releaseActions(request) {
  const options = [];
  if (request.status === 'requested' && can('release:validate')) options.push(button('Validate',`data-action="release" data-id="${escapeHTML(request.id)}" data-release-action="validate"`,'secondary button-small'));
  if (request.status === 'validated' && can('release:approve')) options.push(button('Simulate approval',`data-action="release" data-id="${escapeHTML(request.id)}" data-release-action="approve"${isOwnRequest(request) ? ' title="Switch to a different persona to approve this request"' : ''}`,'primary button-small',isOwnRequest(request)));
  if (['requested','validated'].includes(request.status) && can('release:reject')) options.push(button('Reject',`data-action="release" data-id="${escapeHTML(request.id)}" data-release-action="reject"`,'quiet button-small'));
  if (['requested','validated'].includes(request.status) && can('release:cancel')) options.push(button('Cancel',`data-action="release" data-id="${escapeHTML(request.id)}" data-release-action="cancel"`,'quiet button-small'));
  let note = request.status === 'approved' ? 'Simulation complete. Production activation is unavailable in this workspace.' : ['rejected','cancelled'].includes(request.status) ? 'This sample request is closed.' : request.status === 'validated' ? 'Ready for simulated approval by a different persona.' : 'Validate this sample request before approval.';
  if (isOwnRequest(request) && request.status === 'validated' && can('release:approve')) note = 'You created this request. Switch to Approver to review it independently.';
  if (state.identity.role === 'auditor') note = 'Read-only view. Review this sample request and its recorded activity.';
  return `<div class="release-actions"><span class="tiny">${note}</span><div class="action-group">${options.join('')}</div></div>`;
}

function manualProductionPanel(){
  const readiness=state.data?.release_readiness;
  const gates=readiness?.gates||[];
  return '<section class="panel" id="commercial-production-control"><h2>Commercial Production Control</h2><p><strong id="production-lock-status">PRODUCTION LOCKED</strong> · Manual protected release only.</p>'+
    '<p>Deployment and sample approvals never activate commercial production. This workspace has no live operator credentials, paid play or payable invoicing. The production button remains disabled for every development persona.</p>'+
    button('ACTIVATE COMMERCIAL PRODUCTION','id="commercial-production-activate" aria-describedby="production-lock-reason" title="Protected qualification required"','primary',true)+
    '<p id="production-lock-reason">Protected environment, verified independent release evidence and named staff approval are required. No activation route is exposed here.</p><h3>WeTube integration readiness</h3>'+
    '<p>Dashboard demonstration available. External hosted integration is not yet qualified; do not enter actual credentials or player records here.</p>'+
    (gates.length?table(['GATE','STATUS','REQUIREMENT'],gates.map(g=>'<tr><td>'+escapeHTML(g.label)+'</td><td>'+escapeHTML(g.status.replaceAll('_',' '))+'</td><td>'+escapeHTML(g.detail)+'</td></tr>')):empty('Readiness unavailable. Production remains locked.'))+
    '</section>';
}
function releasesPage() {
  return pageHeading('RELEASE <em>REVIEW.</em>','Practice requesting, validating and reviewing releases across development personas.',can('release:request') ? button('New request <span aria-hidden="true">+</span>','data-action="new-release"','primary') : '') + sampleBanner('This is a review simulation. Approving a sample request does not publish a game or pass any production release gate.') + manualProductionPanel() +
    `<div class="release-list">${state.data.releases.map(request => `<article class="release-card"><div class="release-head"><div><h3>${escapeHTML(gameName(request.game_id))}</h3><p>${escapeHTML(operatorName(request.operator_id))} / ${escapeHTML(request.id)}</p></div>${tag(request.status)}</div><div class="release-meta"><span>Requested by <strong>${escapeHTML(roleLabel(request.requested_by))}</strong></span>${request.approved_by ? `<span>Reviewed by <strong>${escapeHTML(roleLabel(request.approved_by))}</strong></span>` : ''}<span>${escapeHTML(dateLabel(request.created_at))}</span></div>${releaseActions(request)}</article>`).join('')}</div>` + (!state.data.releases.length ? empty('No sample release requests. Owner and Operator can create one.') : '') +
    '<div class="notice-panel space-top"><strong>Try the handoff:</strong> create and validate a request as Operator, then use the role selector to switch to Approver. Your sample workspace stays with you while you switch.</div>';
}

function staffPage() {
  return pageHeading('FOUR <em>PERSPECTIVES.</em>','Switch between development personas to inspect the same sample workspace through different permissions.') + sampleBanner('These are development personas. Real staff accounts, invitations and MFA enrollment are managed in the protected staff system.') +
    `<div class="grid-two">${state.roles.map(role => {
      const persona = state.data.staff.find(item => item.role === role.id);
      const active = state.identity.role === role.id;
      const permissions = role.permissions || [];
      return `<article class="persona-card${active ? ' active' : ''}"><div class="persona-head"><span class="role-mark" aria-hidden="true">${escapeHTML(DEFAULT_ROLES.find(item => item.id === role.id)?.mark)}</span>${active ? tag('available','Current role') : '<span class="small-tag">DEVELOPMENT</span>'}</div><h3>${escapeHTML(role.label)}</h3><p>${escapeHTML(role.description || persona?.description)}</p><div class="role-permissions">${permissions.length ? permissions.map(permission => `<span>${escapeHTML(titleCase(permission))}</span>`).join('') : '<span>Read sample data</span>'}</div>${button(active ? 'Current perspective' : `Switch to ${escapeHTML(role.label)}`,`data-action="switch-role" data-role="${escapeHTML(role.id)}"`,'secondary',active)}</article>`;
    }).join('')}</div>`;
}


function idr(value) {
  return 'Rp ' + Number(value || 0).toLocaleString('id-ID');
}
function financePage() {
  const finance=state.data.finance || {profiles:[],invoices:[]};
  const summary=state.data.finance_summary || {draft:0,issued:0,paid:0,overdue:0,outstanding_idr:0,paid_idr:0};
  const profiles=finance.profiles || [];
  const invoices=finance.invoices || [];
  const source=state.data.finance_source || {state:'not_connected',checks:[],invoice_eligibility:'demo_only',data_classification:'sample_only'};
  const sourcePanel='<section class="panel finance-readiness"><div class="panel-header"><h2>GENESIS INTEGRATION READINESS</h2>'+tag('pending','Not connected')+'</div><p>Signed Genesis usage data is not connected to this development dashboard. Existing invoice counts are synthetic. This service cannot issue commercial invoices.</p><div class="finance-checks">'+(source.checks||[]).map(item=>'<div class="finance-check"><span aria-hidden="true">'+(item.passed?'✓':'○')+'</span><span>'+escapeHTML(item.label)+'</span>'+tag(item.passed?'available':'pending',item.passed?'Verified':'Required')+'</div>').join('')+'</div><p class="tiny">Evidence: '+escapeHTML(source.data_classification)+' · Invoice eligibility: '+escapeHTML(source.invoice_eligibility)+' · No wallet credentials or provider journal imports in development.</p></section>';
  const rows=profiles.map(profile=>{
    const ready=Boolean(profile.bill_to && profile.billing_email);
    return '<tr><td><strong>'+escapeHTML(operatorName(profile.operator_id))+'</strong><small>'+escapeHTML(profile.operator_id)+'</small></td><td>'+escapeHTML(profile.bill_to || 'Not configured')+'<small>'+escapeHTML(profile.billing_email || 'Missing billing contact')+'</small></td><td>'+idr(profile.monthly_fee)+'<small>Per month · sample</small></td><td>'+idr(profile.usage_fee)+'<small>Per completed demo session</small></td><td>'+tag(ready?'available':'pending',ready?'Configured':'Incomplete')+'</td><td>'+button('Edit profile','data-action="finance-profile" data-id="'+escapeHTML(profile.operator_id)+'"','secondary button-small',!can('finance:manage'))+'</td></tr>';
  });
  const invoiceRows=invoices.map(invoice=>{
    let actions=button('View','data-action="finance-view" data-id="'+escapeHTML(invoice.id)+'"','secondary button-small');
    if(invoice.status==='draft'&&can('finance:issue'))actions+=button('Issue DEMO','data-action="finance-transition" data-op="issue" data-id="'+escapeHTML(invoice.id)+'"','primary button-small');
    if(invoice.status==='issued'&&can('finance:record'))actions+=button('Mark paid (DEMO)','data-action="finance-transition" data-op="mark-paid" data-id="'+escapeHTML(invoice.id)+'"','secondary button-small');
    if(['draft','issued'].includes(invoice.status)&&can('finance:issue'))actions+=button('Void','data-action="finance-transition" data-op="void" data-id="'+escapeHTML(invoice.id)+'"','quiet button-small');
    return '<tr><td><strong>'+escapeHTML(invoice.number)+'</strong><small>'+escapeHTML(invoice.billing_month)+' · Fixture / Unverified</small></td><td>'+escapeHTML(operatorName(invoice.operator_id))+'</td><td>'+idr(invoice.total)+'</td><td>'+tag(invoice.status)+'</td><td>'+escapeHTML(invoice.due_at?dateLabel(invoice.due_at,true):'Not issued')+'</td><td><div class="action-group">'+actions+'</div></td></tr>';
  });
  return pageHeading('FINANCE <em>& BILLING.</em>','Manage sample billing profiles and simulate the complete invoice lifecycle.',can('finance:manage')?button('Create sample invoice','data-action="finance-new-invoice"','primary'):'')+
    sampleBanner('All invoices use synthetic IDR amounts and are marked DEMO. No tax assessment, payable obligation, bank transfer, payment gateway or real operator billing occurs.')+sourcePanel+
    '<div class="metrics">'+metric('Draft invoices',summary.draft,'Pending demo issuance')+metric('Issued invoices',summary.issued,'Unpaid sample invoices')+metric('Overdue sample',summary.overdue,'Not a real receivable')+metric('Paid demo',summary.paid,'Simulated confirmation only')+'</div>'+
    '<div class="grid-two"><section class="panel"><div class="panel-header"><h2>OPEN SAMPLE INVOICES</h2></div><strong class="metric-value">'+idr(summary.outstanding_idr)+'</strong><p class="tiny">Synthetic outstanding amount in IDR. No payment is owed.</p></section><section class="panel"><div class="panel-header"><h2>PAID SIMULATIONS</h2></div><strong class="metric-value">'+idr(summary.paid_idr)+'</strong><p class="tiny">Status-only, no funds have been received.</p></section></div>'+
    '<div class="section-title"><h2>OPERATOR BILLING PROFILES</h2><span class="small-tag">DEVELOPMENT</span></div>'+
    table(['OPERATOR','BILL TO','MONTHLY','USAGE','STATUS','ACTION'],rows,'Development billing profiles')+
    '<div class="section-title"><h2>DEMO INVOICES</h2><span class="small-tag">'+invoices.length+' RECORDS</span></div>'+
    (invoices.length?table(['INVOICE','OPERATOR','TOTAL','STATUS','DUE','ACTIONS'],invoiceRows,'Sample invoice records'):empty('No invoices. Complete a billing profile, then create a demo invoice.'))+
    '<div class="notice-panel space-top"><strong>Approval simulation:</strong> Owner configures a billing profile and drafts an invoice. Switch to Approver to issue the sample invoice, then return to Owner to record a simulated payment. All statuses are non-commercial.</div>';
}
function profileDialog(operatorId) {
  const f=state.data.finance;
  const p=f?.profiles.find(item=>item.operator_id===operatorId);
  if(!p || !can('finance:manage'))return;
  const field=(label,name,val,max=100)=>'<label class="form-field">'+label+'<input name="'+name+'" value="'+escapeHTML(val)+'" maxlength="'+max+'" required></label>';
  const amount=(label,name,val)=>'<label class="form-field">'+label+' (IDR)<input type="number" name="'+name+'" value="'+val+'" min="0" max="1000000000" step="1" required></label>';
  openDialog('BILLING PROFILE', '<p><strong>'+escapeHTML(operatorName(operatorId))+'</strong> · DEMO DATA ONLY</p><form id="finance-profile-form"><input type="hidden" name="operator_id" value="'+escapeHTML(operatorId)+'"><input type="hidden" name="revision" value="'+p.revision+'">'+field('Billing name','bill_to',p.bill_to,120)+field('Billing email','billing_email',p.billing_email,160)+'<label class="form-field">Address (optional)<textarea name="billing_address" maxlength="280" rows="2">'+escapeHTML(p.billing_address)+'</textarea></label><div class="settings-fields">'+amount('Monthly platform fee','monthly_fee',p.monthly_fee)+amount('Per completed sample session','usage_fee',p.usage_fee)+amount('One-time setup (not automatically charged)','setup_fee',p.setup_fee)+'<label class="form-field">Sample tax % (basis points)<input type="number" name="tax_bps" min="0" max="2000" step="1" value="'+p.tax_bps+'" required></label><label class="form-field">Payment terms (days)<input type="number" name="due_days" min="1" max="90" step="1" value="'+p.due_days+'" required></label></div><p class="tiny">IDR only · tax is a configurable demo assumption, not a legal tax determination.</p><p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">'+button('Cancel','data-close-dialog','quiet')+'<button class="button button-primary" type="submit">Save demo profile</button></div></form>');
}
function newInvoiceDialog() {
  if(!can('finance:manage'))return;
  const options=(state.data.finance?.profiles||[]).filter(p=>p.bill_to&&p.billing_email);
  if(!options.length){notice('Configure at least one operator billing profile before creating a sample invoice.',true);return;}
  const month=new Date().toISOString().slice(0,7);
  openDialog('CREATE DEMO INVOICE','<p>Invoices are synthetic snapshots from local sample sessions and explicitly configured mock fees.</p><form id="finance-invoice-form"><label class="form-field">Operator<select name="operator_id" required>'+options.map(p=>'<option value="'+escapeHTML(p.operator_id)+'">'+escapeHTML(operatorName(p.operator_id))+'</option>').join('')+'</select></label><label class="form-field">Billing month<input type="month" name="billing_month" value="'+month+'" max="'+month+'" required></label><p class="tiny">One active demo invoice per operator per billing month. Repeated requests are rejected.</p><p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">'+button('Cancel','data-close-dialog','quiet')+'<button class="button button-primary" type="submit">Create draft (DEMO)</button></div></form>');
}
function invoiceViewDialog(id) {
  const i=state.data.finance?.invoices.find(row=>row.id===id);
  if(!i)return;
  const lines=i.lines.map(line=>'<tr><td>'+escapeHTML(line.description)+'</td><td>'+line.quantity+'</td><td>'+idr(line.unit_amount)+'</td><td>'+idr(line.amount)+'</td></tr>');
  openDialog('DEMO INVOICE','<section class="invoice-preview"><div class="invoice-stamp">NOT PAYABLE · DEMO ONLY</div><h3>'+escapeHTML(i.number)+'</h3><p>'+escapeHTML(i.bill_to)+'<br>'+escapeHTML(i.billing_email)+'<br>'+escapeHTML(i.billing_address||'')+'</p><p><strong>Period:</strong> '+escapeHTML(i.billing_month)+' · <strong>Status:</strong> '+escapeHTML(i.status)+'</p>'+table(['DESCRIPTION','QTY','RATE','AMOUNT'],lines,'Invoice lines')+'<p>Subtotal <strong>'+idr(i.subtotal)+'</strong></p><p>Sample tax basis points: '+i.tax_bps+' · '+idr(i.tax_amount)+'</p><h3>TOTAL '+idr(i.total)+'</h3><p class="tiny">Issued: '+escapeHTML(i.issued_at?dateLabel(i.issued_at):'Not issued')+' · Due: '+escapeHTML(i.due_at?dateLabel(i.due_at,true):'Not assigned')+'</p></section><p class="tiny">Preview only. No legal tax invoice, payment instruction or PDF export.</p><div class="dialog-footer">'+button('Close','data-close-dialog','secondary')+'</div>');
}
function financeTransitionDialog(id,action) {
  const i=state.data.finance?.invoices.find(row=>row.id===id);
  if(!i)return;
  const label=action==='issue'?'Issue demo invoice':action==='mark-paid'?'Confirm demo paid status':'Void demo invoice';
  openDialog(label.toUpperCase(),'<p><strong>'+escapeHTML(i.number)+'</strong> · '+escapeHTML(operatorName(i.operator_id))+'</p><p>'+escapeHTML(label)+'? This changes only sample invoice status and does not create a legal invoice or confirm a real payment.</p><p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">'+button('Cancel','data-close-dialog','quiet')+button(label,'data-finance-confirm="'+action+'" data-id="'+escapeHTML(id)+'"','primary')+'</div>');
}

function commercialPage(){
  if(!state.data?.commercial_v2?.enabled)return pageHeading('COMMERCIAL <em>V2.</em>','Feature disabled in this workspace.')+empty('Commercial V2 preview is unavailable.');
  const configs=state.data.commercial_v2.currencies||[];
  const options=state.data.operators.map(op=>'<option value="'+escapeHTML(op.id)+'">'+escapeHTML(op.name)+'</option>').join('');
  const versionOptions=configs.map(c=>'<option value="'+escapeHTML(c.operator_id)+'|'+escapeHTML(c.version)+'">'+escapeHTML(operatorName(c.operator_id))+' / v'+escapeHTML(c.version)+' / '+escapeHTML(c.invoice.code)+'</option>').join('');
  const field=(name,label,value,kind='text')=>'<label>'+escapeHTML(label)+'<input name="'+name+'" type="'+kind+'" value="'+escapeHTML(value)+'" required '+(kind==='number'?'min="0" max="10000" step="1"':'maxlength="32"')+'></label>';
  const moneyFields=(prefix,label,code,rate)=>field(prefix+'_code',label+' code',code)+field(prefix+'_scale','Minor-unit precision','0','number')+field(prefix+'_rate_n','Rate numerator',rate)+field(prefix+'_rate_d','Rate denominator','1');
  const setup=can('operators:write')?'<form id="commercial-currency-form" class="panel"><h2>Currency configuration</h2><p>Each save appends a new synthetic version. Rates are target minor units per transaction minor unit. This does not modify existing game settings or balances.</p><div class="filter-row"><label>Operator<select name="operator_id">'+options+'</select></label>'+field('transaction_code','Transaction code','TESTCOIN')+field('transaction_scale','Transaction precision','0','number')+'</div><h3>Display currency</h3><div class="filter-row">'+moneyFields('display','Display','TESTCOIN','1')+field('display_name','Display name','Test coin')+field('display_symbol','Symbol','TC')+'</div><h3>Reference valuation</h3><div class="filter-row">'+moneyFields('reference','Reference','IDR','100')+'</div><h3>Invoice denomination (hypothetical)</h3><div class="filter-row">'+moneyFields('invoice','Invoice','IDR','100')+field('locale','Locale','id-ID')+'<label>Rounding<select name="rounding"><option>HALF_UP</option><option>HALF_EVEN</option><option>DOWN</option></select></label></div><button class="button button-primary" type="submit">Save sample currency version</button><p id="commercial-config-feedback" role="status"></p></form>':empty('Read-only role. Switch to Owner or Operator to configure sample currencies.');
  const history=configs.length?table(['OPERATOR','VERSION','TRANSACTION','DISPLAY','REFERENCE','INVOICE'],configs.map(c=>'<tr><td>'+escapeHTML(operatorName(c.operator_id))+'</td><td>v'+escapeHTML(c.version)+'<small>'+escapeHTML(dateLabel(c.effective_at))+'</small></td><td>'+escapeHTML(c.transaction.code)+'</td><td>'+escapeHTML(c.display.code)+'</td><td>'+escapeHTML(c.reference.code)+'</td><td>'+escapeHTML(c.invoice.code)+'<small>'+escapeHTML(c.invoice.rate.numerator)+' / '+escapeHTML(c.invoice.rate.denominator)+'</small></td></tr>')):empty('No sample currency versions saved yet.');
  const simulator=configs.length?'<form id="commercial-simulator-form" class="panel"><h2>Billing simulator</h2><p>Hypothetical amounts only. No source-verified revenue, invoice issuance, contract activation or real payments.</p><div class="filter-row"><label>Currency snapshot<select name="snapshot">'+versionOptions+'</select></label><label>Model<select name="model"><option value="gross_usage">Gross usage</option><option value="net_consumption">Net consumption</option><option value="purchase_revenue">Purchase revenue sharing</option><option value="fixed_usage">Fixed access fee</option></select></label>'+field('gross_minor','Hypothetical gross minor units','1000')+field('returns_minor','Eligible returns minor units','200')+field('purchase_invoice_minor','Hypothetical purchase revenue (invoice minor units)','200000')+field('access_count','Hypothetical unique access count','4')+field('fee_bps','Fee basis points (2000 = 20%)','2000','number')+field('fixed_invoice_minor','Fixed fee (invoice minor units)','500')+'</div><button class="button button-primary" type="submit">Calculate sample fee</button><p id="commercial-simulator-feedback" role="status"></p><pre id="commercial-simulator-result" style="white-space:pre-wrap" aria-live="polite"></pre></form>':empty('Save a sample currency configuration before running the simulator.');
  return pageHeading('COMMERCIAL <em>V2.</em>','Versioned currency configuration and exact-rational fee simulation.')+sampleBanner('SYNTHETIC TEST CURRENCY ONLY. Production admission is locked. This preview cannot connect a real operator wallet or issue a commercial invoice.')+setup+'<section class="panel"><h2>Currency version history</h2>'+history+'</section>'+simulator;
}

document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['commercial-currency-form','commercial-simulator-form'].includes(form.id))return;
  event.preventDefault();
  if(!form.reportValidity())return;
  const submit=form.querySelector('[type=submit]');
  if(submit.disabled)return;
  submit.disabled=true;
  const values=Object.fromEntries(new FormData(form));
  const feedback=$(form.id==='commercial-currency-form'?'commercial-config-feedback':'commercial-simulator-feedback');
  feedback.textContent='Processing sample request…';
  try{
    if(form.id==='commercial-currency-form'){
      const records=state.data.commercial_v2.currencies.filter(x=>x.operator_id===values.operator_id);
      values.expected_version=records.at(-1)?.version||0;
      for(const key of ['transaction_scale','display_scale','reference_scale','invoice_scale'])values[key]=Number(values[key]);
      await post('/api/commercial-v2/currencies',values);
      await loadWorkspace();
      notice('Sample currency version saved.');
    }else{
      const [operator_id,v]=values.snapshot.split('|');
      delete values.snapshot;
      const result=await post('/api/commercial-v2/simulate',{...values,operator_id,currency_version:Number(v),fee_bps:Number(values.fee_bps)});
      $('commercial-simulator-result').textContent='SAMPLE FEE: '+result.fee_minor+' '+result.invoice_currency+' minor units\nInvoice precision: '+result.invoice_scale+'\nTransaction gross: '+result.gross_minor+' '+result.currency_snapshot.transaction.code+' minor units\nNet: '+result.net_minor+'\nDisplay gross: '+result.display_gross_minor+' '+result.currency_snapshot.display.code+'\nReference gross: '+result.reference_gross_minor+' '+result.currency_snapshot.reference.code+'\nCurrency snapshot v'+result.currency_version+'\nCommercial invoice eligible: NO';
      feedback.textContent='Synthetic calculation completed.';
    }
  }catch(error){feedback.textContent=error.message;notice(error.message,true);}
  finally{submit.disabled=false;}
});

function identityV2Page(){
 const v2=state.data?.commercial_v2;
 if(!v2?.enabled)return pageHeading('OPERATOR <em>IDENTITY.</em>','Feature disabled.')+empty('This preview is unavailable.');
 const profiles=v2.profiles||[],players=v2.players||[],configs=v2.currencies||[];
 const operators=state.data.operators.map(op=>'<option value="'+escapeHTML(op.id)+'">'+escapeHTML(op.name)+'</option>').join('');
 const snapshots=configs.map(c=>'<option value="'+escapeHTML(c.operator_id)+'|'+escapeHTML(c.version)+'">'+escapeHTML(operatorName(c.operator_id))+' / v'+escapeHTML(c.version)+' / '+escapeHTML(c.transaction.code)+'</option>').join('');
 const field=(key,label,val,type='text')=>'<label>'+escapeHTML(label)+'<input name="'+key+'" type="'+type+'" value="'+escapeHTML(val)+'" required></label>';
 const profileForm=can('operators:write')?'<form id="v2-profile-form" class="v2-form"><h2>Operator configuration</h2><p>Only fictional TEST labels and .invalid domains. Limits are metadata; no live enforcement or credential storage.</p><div class="v2-fields"><label>Operator<select name="operator_id">'+operators+'</select></label>'+field('company_label','Synthetic company','TEST ALPHA')+field('website_domain','Synthetic domain','test-alpha.invalid')+field('return_origin','Return origin','https://test-alpha.invalid')+field('billing_timezone','Billing timezone','Asia/Jakarta')+field('session_limit','Sample session limit','10','number')+field('usage_limit_minor','Sample usage limit (minor units)','10000')+field('contract_start','Proposed contract start','2026-11-30','date')+'</div><button class="button button-primary" type="submit">Save operator profile</button><p id="v2-profile-feedback" role="status"></p></form>':empty('Read-only role. Operator profile changes require operators:write.');
 const profileHistory=profiles.length?table(['OPERATOR','VERSION','COMPANY','DOMAIN','SESSION LIMIT','USAGE LIMIT','HEALTH'],profiles.map(p=>'<tr><td>'+escapeHTML(operatorName(p.operator_id))+'</td><td>v'+escapeHTML(p.version)+'</td><td>'+escapeHTML(p.company_label)+'</td><td>'+escapeHTML(p.website_domain)+'</td><td>'+escapeHTML(p.session_limit)+'</td><td>'+escapeHTML(p.usage_limit_minor)+'</td><td>Not connected</td></tr>')):empty('No sample operator profiles.');
 const lookup=can('operators:write')&&configs.length?'<form id="v2-player-form" class="v2-form"><h2>Identity resolution rehearsal</h2><p>Resolve a synthetic player against a currency snapshot. Repeated resolutions preserve the same ID and fingerprint within this workspace. This is not a real player or game session.</p><div class="v2-fields"><label>Currency snapshot<select name="snapshot">'+snapshots+'</select></label>'+field('sample_ref','Synthetic player reference','TEST-P000001')+'</div><button class="button button-primary" type="submit">Resolve sample identity</button><p id="v2-player-feedback" role="status"></p></form>':empty(configs.length?'Read-only role.':'Save a currency configuration in Commercial V2 first.');
 const playerHistory=players.length?table(['OPERATOR','REFERENCE','PLAYER ID','PSEUDONYMOUS FINGERPRINT','LEGACY ALIASES','CURRENCY VERSIONS'],players.map(p=>'<tr><td>'+escapeHTML(operatorName(p.operator_id))+'</td><td>'+escapeHTML(p.sample_ref)+'</td><td>'+escapeHTML(p.player_id)+'</td><td>'+escapeHTML(p.fingerprint)+'</td><td>'+escapeHTML(p.legacy_aliases.length)+'</td><td>'+escapeHTML(p.currency_versions.join(', '))+'</td></tr>')):empty('No synthetic identities resolved.');
 const display=configs.length?'<form id="v2-display-form" class="v2-form"><h2>Currency display preview</h2><p>Format canonical transaction minor units using a selected immutable snapshot. This does not update a balance.</p><div class="v2-fields"><label>Currency snapshot<select name="snapshot">'+snapshots+'</select></label>'+field('amount_minor','Transaction amount (minor units)','1000')+'</div><button type="submit" class="button button-primary">Format sample amount</button><p id="v2-display-feedback" role="status"></p><pre id="v2-display-result" class="v2-result" aria-live="polite"></pre></form>':empty('Configure sample currency to preview its formatting.');
 return pageHeading('OPERATOR <em>IDENTITY.</em>','Versioned sample profiles, pseudonymous identity rehearsal and currency display.')+sampleBanner('SYNTHETIC ONLY. Identity persistence is limited to this isolated browser workspace. No production player, wallet or credential connection.')+profileForm+'<section class="panel"><h2>Operator profile history</h2>'+profileHistory+'</section>'+lookup+'<section class="panel"><h2>Players & fingerprints (sample)</h2>'+playerHistory+'</section>'+display;
}

document.addEventListener('submit',async event=>{
 const form=event.target;
 if(!['v2-profile-form','v2-player-form','v2-display-form'].includes(form.id))return;
 event.preventDefault();
 if(!form.reportValidity())return;
 const submit=form.querySelector('[type=submit]');
 if(submit.disabled)return;
 submit.disabled=true;
 const type=form.id.slice(3,-5),feedback=$('v2-'+type+'-feedback'),values=Object.fromEntries(new FormData(form));
 feedback.textContent='Processing sample request...';
 try{
  if(type==='profile'){
   values.expected_version=(state.data.commercial_v2.profiles||[]).filter(x=>x.operator_id===values.operator_id).at(-1)?.version||0;
   values.session_limit=Number(values.session_limit);
   await post('/api/commercial-v2/operator-profiles',values);
   await loadWorkspace();notice('Sample operator profile saved.');
  }else{
   const [operator_id,version]=values.snapshot.split('|');delete values.snapshot;
   const payload={...values,operator_id,currency_version:Number(version)};
   if(type==='player'){
    await post('/api/commercial-v2/players/resolve',payload);
    await loadWorkspace();notice('Sample identity resolved.');
   }else{
    const r=await post('/api/commercial-v2/display',payload);
    $('v2-display-result').textContent=r.display_text+'\nOriginal: '+r.transaction_minor+' '+r.transaction_code+' minor units\nSnapshot v'+r.currency_version+'\nSynthetic only.';
    feedback.textContent='Sample display formatted.';
   }
  }
 }catch(e){feedback.textContent=e.message;notice(e.message,true);}
 finally{submit.disabled=false;}
});

function policyV2Page(){
 const v2=state.data?.commercial_v2;
 if(!v2?.enabled)return pageHeading('BILLING <em>POLICIES.</em>','Feature disabled.')+empty('This preview is unavailable.');
 const policies=v2.policies||[],approvals=v2.approvals||[],configs=v2.currencies||[];
 const scopes='<option value="global">Global default</option>'+state.data.operators.map(op=>'<option value="'+escapeHTML(op.id)+'">'+escapeHTML(op.name)+' default</option>'+op.games.map(g=>'<option value="'+escapeHTML(op.id+'|'+g)+'">'+escapeHTML(op.name+' / '+g)+'</option>').join('')).join('');
 const input=(key,label,value,type='text')=>'<label>'+escapeHTML(label)+'<input name="'+key+'" type="'+type+'" value="'+escapeHTML(value)+'" required></label>';
 const draft=state.identity.role==='owner'?'<form id="v2-policy-draft" class="v2-form"><h2>Draft sample policy</h2><p>Effective immediately on simulated approval. No contract or real tariff becomes active.</p><div class="v2-fields"><label>Scope<select name="scope">'+scopes+'</select></label><label>Model<select name="model"><option value="gross_usage">Gross usage</option><option value="net_consumption">Net consumption</option><option value="purchase_revenue">Purchase revenue</option><option value="fixed_usage">Fixed access fee</option></select></label>'+input('fee_bps','Fee basis points','2000','number')+input('fixed_invoice_minor','Fixed fee (invoice minor units)','0')+'</div><button class="button button-primary" type="submit">Save draft policy</button><p id="policy-draft-status" role="status"></p></form>':empty('Switch to Owner to draft a sample policy.');
 const history=policies.length?table(['SCOPE','VERSION','MODEL','FEE BPS','STATUS','ACTION'],policies.map(p=>{const approved=approvals.some(a=>a.policy_id===p.policy_id);return '<tr><td>'+escapeHTML(p.operator_id?operatorName(p.operator_id)+(p.game_id?' / '+p.game_id:' / default'):'Global default')+'</td><td>v'+escapeHTML(p.version)+'</td><td>'+escapeHTML(p.model)+'</td><td>'+escapeHTML(p.fee_bps)+'</td><td>'+escapeHTML(approved?'Simulated approved':'Draft')+'</td><td>'+(state.identity.role==='approver'&&!approved?'<form class="v2-policy-approve"><input type="hidden" name="policy_id" value="'+escapeHTML(p.policy_id)+'"><button class="button button-primary button-small" type="submit">Simulate approval</button></form>':'No action')+'</td></tr>';})):empty('No sample policies.');
 const choices=configs.flatMap(c=>{const op=state.data.operators.find(o=>o.id===c.operator_id);return (op?.games||[]).map(g=>'<option value="'+escapeHTML(c.operator_id+'|'+g+'|'+c.version)+'">'+escapeHTML(operatorName(c.operator_id)+' / '+g+' / currency v'+c.version)+'</option>');}).join('');
 const sim=choices?'<form id="v2-policy-simulate" class="v2-form"><h2>Resolve & simulate policy</h2><p>Game override first, then operator default, then global default. Only simulated approved policies are selected.</p><div class="v2-fields"><label>Operator / game / snapshot<select name="scope">'+choices+'</select></label>'+input('gross_minor','Hypothetical gross minor units','1000')+input('returns_minor','Hypothetical eligible returns','200')+input('purchase_invoice_minor','Hypothetical purchase invoice minor units','0')+input('access_count','Hypothetical access count','4')+'</div><button class="button button-primary" type="submit">Resolve and calculate</button><p id="policy-sim-status" role="status"></p><pre id="policy-sim-result" class="v2-result"></pre></form>':empty('Save a sample currency snapshot first.');
 return pageHeading('BILLING <em>POLICIES.</em>','Versioned commercial policy hierarchy and approval rehearsal.')+sampleBanner('SYNTHETIC ONLY. Role switching does not demonstrate independent-person finance approval.')+draft+'<section class="panel"><h2>Policy version history</h2>'+history+'</section>'+sim;
}
document.addEventListener('submit',async event=>{
 const form=event.target,approve=form.classList.contains('v2-policy-approve');
 if(!approve&&!['v2-policy-draft','v2-policy-simulate'].includes(form.id))return;
 event.preventDefault();
 if(!form.reportValidity())return;
 const submit=form.querySelector('[type=submit]');if(submit.disabled)return;submit.disabled=true;
 const values=Object.fromEntries(new FormData(form));
 try{
  if(approve){await post('/api/commercial-v2/policies/approve',values);await loadWorkspace();notice('Sample approval recorded.');}
  else if(form.id==='v2-policy-draft'){
   const parts=values.scope.split('|'),operator_id=parts[0]==='global'?null:parts[0],game_id=parts[1]||null;
   delete values.scope;
   const previous=(state.data.commercial_v2.policies||[]).filter(p=>p.operator_id===operator_id&&p.game_id===game_id).at(-1);
   await post('/api/commercial-v2/policies',{...values,operator_id,game_id,fee_bps:Number(values.fee_bps),expected_version:previous?.version||0,effective_at:null});
   await loadWorkspace();notice('Sample draft saved.');
  }else{
   const [operator_id,game_id,version]=values.scope.split('|');delete values.scope;
   const r=await post('/api/commercial-v2/policies/simulate',{...values,operator_id,game_id,currency_version:Number(version)});
   $('policy-sim-result').textContent='Selected: '+r.policy_id+' / v'+r.policy_version+'\nModel: '+r.model+'\nSample fee: '+r.fee_minor+' '+r.invoice_currency+' minor units\nCommercial invoice eligible: NO';
   $('policy-sim-status').textContent='Synthetic policy simulation complete.';
  }
 }catch(e){notice(e.message,true);}
 finally{submit.disabled=false;}
});

function usageV2Page(){
 const v2=state.data?.commercial_v2;if(!v2?.enabled)return pageHeading('USAGE <em>RECONCILIATION.</em>','Feature disabled.')+empty('Preview unavailable.');
 const runs=v2.usage_runs||[],configs=v2.currencies||[];
 const playerChoices='<option value="">Unattributed sample</option>'+(v2.players||[]).map(p=>'<option value="'+escapeHTML(p.player_id)+'">'+escapeHTML(operatorName(p.operator_id)+' / '+p.sample_ref)+'</option>').join('');
 const options=configs.flatMap(c=>{const op=state.data.operators.find(o=>o.id===c.operator_id);return (op?.games||[]).map(g=>'<option value="'+escapeHTML(c.operator_id+'|'+g+'|'+c.version)+'">'+escapeHTML(operatorName(c.operator_id)+' / '+g+' / currency v'+c.version)+'</option>');}).join('');
 const form=can('operators:write')&&options?'<form id="v2-usage-run" class="v2-form"><h2>Controlled reconciliation rehearsal</h2><p>Generate isolated synthetic provider and operator fixture records. No wallet, actual game round, signed operator evidence or payment is involved.</p><div class="v2-fields"><label>Operator / game / snapshot<select name="scope">'+options+'</select></label><label>Sample player<select name="player_id">'+playerChoices+'</select></label><label>Evidence scenario<select name="scenario"><option value="mixed">Mixed scenarios</option><option value="matched">Matched</option><option value="missing">Missing receipt</option><option value="duplicate">Duplicate receipt</option><option value="amount">Amount mismatch</option><option value="currency">Currency mismatch</option><option value="pending">Pending</option><option value="reversed">Reversed</option><option value="unexpected">Unexpected receipt</option></select></label></div><button type="submit" class="button button-primary">Generate & reconcile test records</button><p id="v2-usage-status" role="status"></p></form>':empty(options?'Read-only role.':'Configure a sample currency snapshot first.');
 const history=runs.length?table(['RUN','OPERATOR / GAME','SCENARIO','STATUS','MATCHED','ISSUES'],[...runs].reverse().map(r=>'<tr><td>'+escapeHTML(r.run_id.slice(0,18))+'<small>'+escapeHTML(dateLabel(r.created_at))+'</small></td><td>'+escapeHTML(operatorName(r.operator_id))+'<small>'+escapeHTML(r.game_id)+'</small></td><td>'+escapeHTML(r.scenario)+'</td><td>'+escapeHTML(r.result.status)+'</td><td>'+escapeHTML(r.result.matched_count)+'</td><td>'+escapeHTML(r.result.issues.length)+'</td></tr>')):empty('No reconciliation rehearsals yet.');
 const last=runs.at(-1);
 const details=last?'<section class="panel"><h2>Latest run · '+escapeHTML(last.result.status)+'</h2><p>Currency snapshot v'+escapeHTML(last.currency_version)+' · Commercial invoice eligible: NO</p>'+table(['REFERENCE','STATUS','ISSUES'],last.result.results.map(r=>'<tr><td>'+escapeHTML(r.reference)+'</td><td>'+escapeHTML(r.status)+'</td><td>'+escapeHTML(r.codes.join(', ')||'None')+'</td></tr>'))+'<h3>Matched amounts by currency (minor units)</h3>'+table(['CURRENCY','COUNT','GROSS','RETURNS','NET'],last.result.matched_totals_by_currency.map(t=>'<tr><td>'+escapeHTML(t.currency)+' / '+escapeHTML(t.scale)+'</td><td>'+escapeHTML(t.count)+'</td><td>'+escapeHTML(t.gross_minor)+'</td><td>'+escapeHTML(t.returns_minor)+'</td><td>'+escapeHTML(t.net_minor)+'</td></tr>'))+'</section>':'';
 return pageHeading('USAGE <em>RECONCILIATION.</em>','Append-only sample evidence runs and discrepancy detection.')+sampleBanner('SYNTHETIC ONLY. A matched fixture is not independently verified operator usage and never becomes billable.')+'<section class="panel"><h2>Protected evidence boundary</h2><p id="protected-evidence-boundary">Signed statement ingestion and immutable commercial evidence remain restricted to the isolated local Core QA engine. This hosted workspace cannot receive real operator statements, private keys or commercial transactions.</p></section>'+form+details+'<section class="panel"><h2>Run history</h2>'+history+'</section>';
}
document.addEventListener('submit',async event=>{
 const form=event.target;if(form.id!=='v2-usage-run')return;
 event.preventDefault();if(!form.reportValidity())return;
 const submit=form.querySelector('[type=submit]');if(submit.disabled)return;submit.disabled=true;
 const values=Object.fromEntries(new FormData(form));
 const [operator_id,game_id,version]=values.scope.split('|');
 // Keep the same key when retrying an uncertain request with the same inputs.
 const requestKey=JSON.stringify([operator_id,game_id,version,values.scenario,values.player_id]);
 if(form.dataset.requestKey!==requestKey){form.dataset.requestKey=requestKey;form.dataset.requestId='test_'+crypto.randomUUID();}
 try{
  await post('/api/commercial-v2/usage-runs',{operator_id,game_id,currency_version:Number(version),scenario:values.scenario,...(values.player_id?{player_id:values.player_id}:{}),request_id:form.dataset.requestId});
  await loadWorkspace();notice('Synthetic reconciliation saved.');
 }catch(e){const status=$('v2-usage-status');if(status)status.textContent=e.message;notice(e.message,true);}
 finally{submit.disabled=false;}
});

function analyticsV2Page(){
 if(!state.data?.commercial_v2?.enabled)return pageHeading('USAGE <em>ANALYTICS.</em>','Feature disabled.')+empty('Preview unavailable.');
 const choices=(items,key,label)=>'<option value="">All</option>'+items.map(x=>'<option value="'+escapeHTML(x[key])+'">'+escapeHTML(label(x))+'</option>').join('');
 return pageHeading('USAGE <em>ANALYTICS.</em>','Reconciled synthetic transaction records, grouped by operator, game and player.')+
 sampleBanner('SAMPLE DATA ONLY. No live wallet, revenue, commercial invoice, or production eligibility.')+
 '<section id="analytics-v2"><form class="v2-form" id="analytics-v2-form"><h2>Filter usage records</h2><div class="v2-fields">'+
 '<label>Operator<select name="operator_id">'+choices(state.data.operators,'id',x=>x.name)+'</select></label>'+
 '<label>Game<select name="game_id">'+choices(state.data.games,'id',x=>x.name)+'</select></label>'+
 '<label>Player<select name="player_id">'+choices(state.data.commercial_v2.players||[],'player_id',x=>x.fingerprint)+'</select></label>'+
 '<label>Reconciliation<select name="status"><option value="">All</option><option>matched</option><option>attention</option><option>pending</option><option>excluded</option></select></label>'+
 '<label>Search<input name="q" maxlength="120" placeholder="Usage, session or reference"></label><label>From (UTC)<input type="date" name="from"></label><label>Through (UTC)<input type="date" name="to"></label></div>'+
 '<button type="submit" class="button button-primary">Apply filters</button> <a id="analytics-v2-csv" class="button button-secondary" href="/api/commercial-v2/analytics.csv">Download CSV</a><p id="analytics-v2-status" role="status">Loading sample records…</p></form><div id="analytics-v2-results"></div><section class="panel" id="analytics-v2-detail" hidden><h2>Transaction evidence</h2><pre class="v2-result" id="analytics-v2-proof"></pre><p id="analytics-v2-invoice-status" role="status"></p><pre class="v2-result" id="analytics-v2-invoice"></pre></section></section>';
}
async function loadAnalyticsV2(root,page=1){
 const form=root.querySelector('form'),status=root.querySelector('#analytics-v2-status'),output=root.querySelector('#analytics-v2-results');
 const q=new URLSearchParams([...new FormData(form)].filter(([,v])=>v!==''));
 const csv=new URLSearchParams(q);q.set('page',String(page));
 const generation=String(Number(root.dataset.generation||0)+1);root.dataset.generation=generation;
 status.textContent='Loading sample records…';output.innerHTML='';root.querySelector('#analytics-v2-detail').hidden=true;
 try{
  const data=await api('/api/commercial-v2/analytics?'+q);
  if(!root.isConnected||root.dataset.generation!==generation)return;
  root.querySelector('#analytics-v2-csv').href='/api/commercial-v2/analytics.csv?'+csv;
  status.textContent=data.total_rows+' synthetic transaction records · '+data.status_counts.matched+' matched · '+data.attributed_players+' attributed players';
  const totals=(heading,items,group)=>'<section class="panel"><h2>'+heading+'</h2>'+ (items.length?table([group,'CURRENCY / SCALE','MATCHED','GROSS','RETURNS','NET'],items.map(t=>'<tr><td>'+escapeHTML(t.group??'Unattributed / all')+'</td><td>'+escapeHTML(t.currency+' / '+t.scale)+'</td><td>'+escapeHTML(t.matched_count)+'</td><td>'+escapeHTML(t.gross_minor)+'</td><td>'+escapeHTML(t.returns_minor)+'</td><td>'+escapeHTML(t.net_minor)+'</td></tr>')):empty('No matched sample records.'))+'</section>';
  output.innerHTML=totals('Matched totals by currency',data.raw_totals,'SCOPE')+totals('Operator analytics',data.by_operator,'OPERATOR')+totals('Game analytics',data.by_game,'GAME')+totals('Player analytics',data.by_player,'PLAYER')+
   '<section class="panel"><h2>Reference valuation (per-event snapshot rounding)</h2>'+ (data.reference_totals.length?table(['REFERENCE CURRENCY','SCALE','NET MINOR'],data.reference_totals.map(t=>'<tr><td>'+escapeHTML(t.currency)+'</td><td>'+escapeHTML(t.scale)+'</td><td>'+escapeHTML(t.net_minor)+'</td></tr>')):empty('No matched valuation.'))+'</section>'+
   '<section class="panel"><h2>Transaction records</h2>'+ (data.rows.length?table(['REFERENCE','OPERATOR / GAME','CURRENCY','STATUS','NET MINOR','EVIDENCE'],data.rows.map(r=>'<tr><td>'+escapeHTML(r.reference)+'</td><td>'+escapeHTML(r.operator_id)+'<small>'+escapeHTML(r.game_id)+'</small></td><td>'+escapeHTML(r.currency+' / '+r.scale)+'</td><td>'+escapeHTML(r.reconciliation_status)+'</td><td>'+escapeHTML(r.net_eligible_minor??'Excluded')+'</td><td><button type="button" class="button button-secondary" data-analytics-detail="'+escapeHTML(r.reference)+'">View</button></td></tr>')):empty('No matching records.'))+
   '<p>Page '+data.page+' · '+data.total_rows+' records</p>'+ (page>1?'<button type="button" class="button button-secondary" data-analytics-page="'+(page-1)+'">Previous</button> ':'')+(data.page*data.limit<data.total_rows?'<button type="button" class="button button-secondary" data-analytics-page="'+(page+1)+'">Next</button>':'')+'</section>';
 }catch(e){if(root.isConnected&&root.dataset.generation===generation){status.textContent=e.message;root.querySelector('#analytics-v2-csv').removeAttribute('href');}}
}
document.addEventListener('submit',event=>{
 if(event.target.id!=='analytics-v2-form')return;
 event.preventDefault();loadAnalyticsV2($('analytics-v2'));
});
document.addEventListener('click',async event=>{
 const target=event.target.closest('[data-analytics-page],[data-analytics-detail]'),root=$('analytics-v2');
 if(!target||!root)return;
 if(target.dataset.analyticsPage){loadAnalyticsV2(root,Number(target.dataset.analyticsPage));return;}
 const detail=root.querySelector('#analytics-v2-detail'),proof=root.querySelector('#analytics-v2-proof'),preview=root.querySelector('#analytics-v2-invoice'),status=root.querySelector('#analytics-v2-invoice-status');
 const reference=target.dataset.analyticsDetail,generation=root.dataset.generation;detail.dataset.reference=reference;
 const current=()=>root.isConnected&&root.dataset.generation===generation&&detail.dataset.reference===reference;
 detail.hidden=false;proof.textContent='Loading…';preview.textContent='';status.textContent='';
 try{
  const r=await api('/api/commercial-v2/analytics/transactions/'+encodeURIComponent(reference));if(!current())return;
  proof.textContent=JSON.stringify(r,null,2);
  status.textContent='Checking sample invoice calculation…';
  try{const invoice=await api('/api/commercial-v2/invoice-previews/'+encodeURIComponent(r.row.run_id));if(!current())return;preview.textContent=JSON.stringify(invoice,null,2);status.textContent='NONPAYABLE SAMPLE CALCULATION';}
  catch(e){if(current())status.textContent='Invoice preview unavailable: '+e.message;}
 }catch(e){if(current())proof.textContent=e.message;}
});
function financeRehearsalPage(){
 if(!state.data?.commercial_v2?.enabled)return pageHeading('FINANCE <em>REHEARSAL.</em>','Feature disabled.')+empty('Preview unavailable.');
 return pageHeading('FINANCE <em>REHEARSAL.</em>','Practice draft, approval, corrections and record tracking without real payment.')+
 sampleBanner('NONPAYABLE SAMPLE ONLY. No actual invoices, funds received, tax liability, bank details or commercial activation.')+
 '<section id="finance-v2"><p role="status" id="finance-v2-status">Loading rehearsal records…</p><div id="finance-v2-content"></div></section>';
}
async function loadFinanceV2(root){
 const status=root.querySelector('#finance-v2-status'),content=root.querySelector('#finance-v2-content');
 status.textContent='Loading rehearsal records…';
 const generation=String(Number(root.dataset.generation||0)+1);root.dataset.generation=generation;
 try{
  const result=await api('/api/commercial-v2/finance-rehearsals');
  if(!root.isConnected||root.dataset.generation!==generation)return;
  const records=result.rehearsals,owner=state.identity.role==='owner',approver=state.identity.role==='approver';
  const runs=(state.data.commercial_v2.usage_runs||[]).filter(r=>r.result.status==='matched'&&r.result.matched_count>0&&r.policy_snapshot&&['gross_usage','net_consumption'].includes(r.policy_snapshot.model)&&!records.some(x=>x.snapshot.run_id===r.run_id));
  const form=owner&&runs.length?'<form class="v2-form" data-finance-v2-create><h2>Create nonpayable rehearsal</h2><div class="v2-fields"><label>Complete synthetic run<select name="run_id">'+runs.map(r=>'<option value="'+escapeHTML(r.run_id)+'">'+escapeHTML(r.game_id+' / '+r.run_id)+'</option>').join('')+'</select></label></div><button type="submit" class="button button-primary">Save sample draft</button></form>':'<section class="panel">'+empty(owner?'Generate a fully matched usage run after simulated policy approval.':'Switch to Owner to save a sample draft.')+'</section>';
  const action=(r,a,label,monetary=false)=>'<form class="v2-form" data-finance-v2-event="'+escapeHTML(r.id)+'" data-event-action="'+a+'">'+(monetary?'<label>Sample amount (minor units)<input name="amount_minor" required pattern="[1-9][0-9]{0,47}" inputmode="numeric"></label>':'')+'<button type="submit" class="button button-secondary">'+label+'</button></form>';
  content.innerHTML=form+(records.length?records.map(r=>{
   const s=r.snapshot,cur=escapeHTML(s.invoice_currency+' / '+s.invoice_scale);
   const actions=(owner&&r.phase==='draft'?action(r,'submit','Submit for sample approval'):'')+(approver&&r.phase==='pending_approval'?action(r,'approve','Approve sample'):'')+(owner&&['draft','pending_approval'].includes(r.phase)?action(r,'void','Void sample'):'')+(r.phase==='approved_sample'&&r.sample_remaining_minor!=='0'?(owner?action(r,'record_sample_payment','Record simulated payment',true):approver?action(r,'record_sample_credit','Record sample credit note',true):''):'');
   return '<section class="panel"><h2>'+escapeHTML(r.number)+' · '+escapeHTML(r.status)+'</h2><p>NONPAYABLE · '+escapeHTML(s.operator_id)+' / '+escapeHTML(s.game_id)+'</p><p>Currency / scale: '+cur+' · Policy v'+escapeHTML(s.policy_version)+' · Currency v'+escapeHTML(s.currency_version)+'</p>'+
    table(['ORIGINAL MINOR','SIMULATED PAYMENT','SAMPLE CREDIT','REMAINING SAMPLE'],['<tr><td>'+escapeHTML(r.original_minor)+'</td><td>'+escapeHTML(r.simulated_payment_minor)+'</td><td>'+escapeHTML(r.simulated_credit_minor)+'</td><td>'+escapeHTML(r.sample_remaining_minor)+'</td></tr>'])+
    '<p><a class="button button-secondary" href="/api/commercial-v2/finance-rehearsals/'+escapeHTML(r.id)+'/detail.csv">Download sample detail CSV</a></p>'+actions+
    '<h3>Append-only rehearsal history</h3>'+(r.events.length?table(['ACTION','PERSONA','AMOUNT MINOR','TIME'],r.events.map(e=>'<tr><td>'+escapeHTML(e.action)+'</td><td>'+escapeHTML(e.actor)+'</td><td>'+escapeHTML(e.amount_minor??'')+'</td><td>'+escapeHTML(dateLabel(e.created_at))+'</td></tr>')):empty('No transitions yet.'))+'</section>';
  }).join(''):empty('No sample finance records.'));
  status.textContent=records.length+' nonpayable rehearsal records';
 }catch(e){if(root.isConnected&&root.dataset.generation===generation)status.textContent=e.message;}
}
document.addEventListener('submit',async event=>{
 const form=event.target,root=$('finance-v2');
 if(!root||!form.matches('[data-finance-v2-create],[data-finance-v2-event]'))return;
 event.preventDefault();if(!form.reportValidity())return;
 const submit=form.querySelector('[type=submit]');if(submit.disabled)return;submit.disabled=true;
 const payload=Object.fromEntries(new FormData(form));
 const id=form.dataset.financeV2Event;
 if(id)payload.action=form.dataset.eventAction;
 const key=JSON.stringify(payload);
 if(form.dataset.requestKey!==key){form.dataset.requestKey=key;form.dataset.requestId='test_'+crypto.randomUUID();}
 payload.request_id=form.dataset.requestId;
 try{
  await post('/api/commercial-v2/finance-rehearsals'+(id?'/'+encodeURIComponent(id)+'/events':''),payload);
  if(root.isConnected)await loadFinanceV2(root);
 }catch(e){if(root.isConnected)$('finance-v2-status').textContent=e.message;}
 finally{submit.disabled=false;}
});
function developerPortalV2Page(){
 const items=[
  ['Development dashboard','Available','Synthetic configuration and reports. Cookie/CSRF only.'],
  ['Local contract sandbox','Available in repository','Read-only fixed examples; isolated loopback HMAC test.'],
  ['Protected operator API','External qualification pending','Separate hosted staging URL and credentials required.'],
  ['Commercial production','Locked','Manual protected approval only.']
 ];
 return pageHeading('DEVELOPER <em>PORTAL V2.</em>','Integration handoff for WeTube and other development teams.')+
 sampleBanner('Contract 2.0.0-preview.1. Local fixture only; never enter real credentials or player records in this dashboard.')+
 '<section class="panel" id="developer-v2-portal"><h2>WeTube integration package</h2><p>Download the versioned documentation and OpenAPI for the standalone local read-only fixture.</p><div class="action-group"><a class="button button-secondary" href="/api/developer-v2/openapi.json">Download fixture OpenAPI</a><a class="button button-secondary" href="/api/developer-v2/handoff.md">Download developer handoff</a></div><h3>Integration environments</h3>'+table(['AREA','STATUS','BOUNDARY'],items.map(r=>'<tr>'+r.map(v=>'<td>'+escapeHTML(v)+'</td>').join('')+'</tr>'))+
 '<h3>Local contract test</h3><p>From provider-dashboard in the source repository, using Node.js 24:</p><pre class="v2-result">npm run contract:smoke\nnpm run contract:local\nnpm run contract:client</pre><p>The local server prints ephemeral credentials in the developer terminal. The client needs those values in its local environment. See the downloaded handoff for details.</p><h3>Read-only fixture endpoints</h3><pre class="v2-result">GET /contract/v2/status\nGET /contract/v2/session-example\nGET /contract/v2/reconciliation-example</pre><p id="developer-v2-boundary">No live game launch, wallet, invoice or production activation. The hosted dashboard does not implement the fixture routes.</p></section>';
}
function displayLabPage(){
  if(!state.data?.commercial_v2?.enabled)return pageHeading('GAME <em>DISPLAY LAB.</em>','Feature disabled.')+empty('This preview is unavailable.');
  return pageHeading('GAME <em>DISPLAY LAB.</em>','Compare one transaction amount across five game currency displays.')+
    sampleBanner('INTERNAL BETA 01 · SAMPLE DATA. These SDK previews do not launch a game or change a wallet.')+
    '<section id="display-lab"><form class="v2-form" id="display-lab-form"><h2>Choose your display</h2><p>Amounts below are original transaction minor units. Changing the display keeps those units intact.</p><div class="v2-fields"><label>Currency snapshot<select name="snapshot"><option value="">Built-in example · VCOIN to IDR</option></select></label><label>Balance<input name="balance" value="10000" inputmode="numeric" required></label><label>Selected stake<input name="stake" value="1000" inputmode="numeric" required></label><label>Settled win<input name="win" value="200" inputmode="numeric" required></label></div><button class="button button-primary" type="submit">Format sample amounts</button><p id="display-lab-status" role="status">Preparing five sample displays…</p></form><div class="display-game-grid" data-display-cards></div><p class="tiny display-lab-note">Display previews use synthetic sessions. Native engine connections and hosted recovery have separate qualification records.</p></section>';
}

const renderers = {overview:overviewPage,games:gamesPage,operators:operatorsPage,ledger:ledgerPage,releases:releasesPage,finance:financePage,commercial:commercialPage,displayLab:displayLabPage,identityV2:identityV2Page,policyV2:policyV2Page,usageV2:usageV2Page,analyticsV2:analyticsV2Page,financeV2:financeRehearsalPage,developerV2:developerPortalV2Page,staff:staffPage};

function renderPage() {
  if (!state.data || !state.identity) return;
  $('page-content').innerHTML = renderers[state.page]();
  document.querySelectorAll('[data-route]').forEach(element => {
    const current = element.dataset.route === state.page;
    element.classList.toggle('active',current);
    if (element.classList.contains('nav-link')) { if (current) element.setAttribute('aria-current','page'); else element.removeAttribute('aria-current'); }
  });
  document.title = `XDPLAY — ${ROUTES[state.page]} · ${roleLabel(state.identity.role)} · Development`;
  if(state.page==='financeV2'){const root=$('finance-v2');if(root)loadFinanceV2(root);}
  if(state.page==='analyticsV2'){const root=$('analytics-v2');if(root)loadAnalyticsV2(root);}
  if(state.page==='displayLab'){
    const root=$('display-lab');
    import('/display-lab.js').then(module=>{if(root?.isConnected)return module.mountDisplayLab(root,{api,configurations:state.data.commercial_v2?.currencies||[],operatorName});}).catch(error=>{if(root?.isConnected)$('display-lab-status').textContent=error.message;});
  }
}

function navigate(route) {
  if (!state.identity || !ROUTES[route]) return;
  state.page = route;
  history.replaceState(null,'','#' + route);
  renderPage();
  $('page-content').focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'auto'});
}

function openDialog(title,content) {
  $('dialog-content').innerHTML = `<div class="dialog-body"><div class="dialog-heading"><div><span class="eyebrow">DEVELOPMENT / SAMPLE DATA</span><h2 id="dialog-title">${title}</h2></div><button type="button" class="dialog-close" data-close-dialog aria-label="Close dialog">×</button></div>${content}</div>`;
  if (!$('workspace-dialog').open) $('workspace-dialog').showModal();
}

function operatorDialog() {
  if (!can('operators:write')) return;
  openDialog('ADD SAMPLE OPERATOR',`<p>Create a virtual operator profile for this session. No live wallet or API credential is created.</p><form id="operator-form"><label class="form-field">Operator name<input name="name" minlength="2" maxlength="80" autocomplete="off" placeholder="e.g. Aurora Demo" required><small>Use a sample name without personal information.</small></label><fieldset class="fieldset"><legend>Game access</legend><div class="checkbox-grid">${state.data.games.map(game => `<label class="checkbox-option"><input type="checkbox" name="games" value="${escapeHTML(game.id)}" checked><span>${escapeHTML(game.name)}</span></label>`).join('')}</div></fieldset><p class="tiny">Currency: VCOIN · Virtual sample credits</p><p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">${button('Cancel','data-close-dialog','quiet')}<button class="button button-primary" type="submit">Create sample operator</button></div></form>`);
}

function releaseDialog() {
  if (!can('release:request')) return;
  const operators = state.data.operators.filter(operator => operator.status === 'enabled' && operator.games.length);
  if (!operators.length) { notice('Add or enable a sample operator before requesting a release.',true); return; }
  openDialog('NEW SAMPLE REQUEST',`<p>Prepare a review simulation. A different persona can approve it after validation.</p><form id="release-form"><label class="form-field">Operator<select name="operator_id" id="release-operator" required>${operators.map(operator => `<option value="${escapeHTML(operator.id)}">${escapeHTML(operator.name)}</option>`).join('')}</select></label><label class="form-field">Game<select name="game_id" id="release-game" required>${operators[0].games.map(id => `<option value="${escapeHTML(id)}">${escapeHTML(gameName(id))}</option>`).join('')}</select></label><p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">${button('Cancel','data-close-dialog','quiet')}<button class="button button-primary" type="submit">Create request</button></div></form>`);
}

function confirmDialog(kind,request) {
  const descriptions = {
    reset:['RESET SAMPLE DATA','This resets the operators, release requests and activity in your current development workspace.','Reset sample data'],
    validate:['VALIDATE SAMPLE REQUEST','Move this sample request to the review stage. This does not validate a real production release.','Validate request'],
    approve:['SIMULATE APPROVAL','Record this persona’s approval of the sample request. No game is published and no production gate is passed.','Simulate approval'],
    reject:['REJECT SAMPLE REQUEST','Mark this sample request as rejected in your development workspace.','Reject request'],
    cancel:['CANCEL SAMPLE REQUEST','Close this sample request in your development workspace.','Cancel request']
  };
  const [title,copy,label] = descriptions[kind];
  openDialog(title,`<p>${copy}</p>${request ? `<div class="notice-panel"><strong>${escapeHTML(gameName(request.game_id))}</strong><br>${escapeHTML(operatorName(request.operator_id))}</div>` : ''}<p class="form-error" id="form-error" role="alert"></p><div class="dialog-footer">${button('Go back','data-close-dialog','quiet')}${button(label,`data-confirm="${kind}"${request ? ` data-id="${escapeHTML(request.id)}"` : ''}`,kind === 'reset' || kind === 'reject' ? 'danger' : 'primary')}</div>`);
}

async function switchRole(role) {
  if (role === state.identity?.role) return;
  const session = await post('/api/development/switch-role',{role});
  acceptSession(session);
  await loadWorkspace();
  notice(`Switched to ${roleLabel(role)}. Your sample workspace is preserved.`);
}

async function runAction(element,task) {
  if (state.busy) return;
  setBusy(true);
  const oldDisabled = element?.disabled;
  if (element) element.disabled = true;
  try { await task(); }
  catch (error) {
    if ($('workspace-dialog').open && $('form-error')) $('form-error').textContent = error.message;
    else notice(error.message,true);
  } finally {
    if (element?.isConnected) element.disabled = Boolean(oldDisabled);
    setBusy(false);
    if (state.identity) $('role-switch').value = state.identity.role;
  }
}

document.addEventListener('click',event => {
  const element = event.target.closest('button,a[data-route]');
  if (!element || element.disabled) return;
  if (element.hasAttribute('data-close-dialog')) { $('workspace-dialog').close(); return; }
  if (element.dataset.route) { event.preventDefault(); navigate(element.dataset.route); return; }
  if (element.dataset.loginRole) {
    runAction(element,async () => {
      setLoginFeedback(`Signing in as ${roleLabel(element.dataset.loginRole)}…`);
      try {
        const session = await post('/api/development/login',{role:element.dataset.loginRole,csrf:state.csrf});
        acceptSession(session);
        state.page = 'overview';
        history.replaceState(null,'','#overview');
        await loadWorkspace();
        $('retry-session').hidden = true;
        window.scrollTo({top:0,behavior:'auto'});
      } catch (error) { setLoginFeedback(error.message,true); $('retry-session').hidden = false; throw error; }
    });
    return;
  }
  if (element.id === 'retry-session') { loadSession(); return; }
  if (element.id === 'logout-button') {
    runAction(element,async () => {
      await post('/api/logout');
      state.identity = null; state.data = null; state.csrf = null; state.ready = false;
      state.filter = {operator:'',game:''};
      history.replaceState(null,'',location.pathname);
      showLogin('Signed out. Preparing a fresh sample workspace…');
      await loadSession();
      notice('Signed out. Your sample session has ended.');
    });
    return;
  }
  const action = element.dataset.action;
  if (action === 'add-operator') { operatorDialog(); return; }
  if (action === 'finance-profile') { profileDialog(element.dataset.id); return; }
  if (action === 'finance-new-invoice') { newInvoiceDialog(); return; }
  if (action === 'finance-view') { invoiceViewDialog(element.dataset.id); return; }
  if (action === 'finance-transition') { financeTransitionDialog(element.dataset.id,element.dataset.op); return; }
  if (element.dataset.financeConfirm) { runAction(element,async()=>{await post('/api/finance/invoices/'+encodeURIComponent(element.dataset.id)+'/'+encodeURIComponent(element.dataset.financeConfirm),{});$('workspace-dialog').close();await loadWorkspace();notice('DEMO invoice status updated. No financial transaction occurred.');});return; }
  if (action === 'config-game') { gameSettingsDialog(element.dataset.id,element.dataset.operator); return; }
  if (action === 'new-release') { releaseDialog(); return; }
  if (action === 'clear-filters') { state.filter = {operator:'',game:''}; renderPage(); return; }
  if (action === 'reset' && can('workspace:reset')) { confirmDialog('reset'); return; }
  if (action === 'release') {
    const request = state.data.releases.find(item => item.id === element.dataset.id);
    const releaseAction = element.dataset.releaseAction;
    if (request && ['validate','approve','reject','cancel'].includes(releaseAction) && can('release:' + releaseAction)) confirmDialog(releaseAction,request);
    return;
  }
  if (element.dataset.confirm) {
    runAction(element,async () => {
      if (element.dataset.confirm === 'reset') {
        await post('/api/development/reset',{confirmation:'RESET DEVELOPMENT'});
        state.filter = {operator:'',game:''};
      } else await post(`/api/release-requests/${encodeURIComponent(element.dataset.id)}/${element.dataset.confirm}`);
      $('workspace-dialog').close();
      await loadWorkspace();
      notice(element.dataset.confirm === 'reset' ? 'Sample workspace reset.' : 'Sample request updated.');
    });
    return;
  }
  if (!action) return;
  runAction(element,async () => {
    if (action === 'refresh') { await loadWorkspace(); notice('Sample workspace refreshed.'); }
    if (action === 'switch-role') await switchRole(element.dataset.role);
    if (action === 'maintenance' && can('games:write')) {
      const game = state.data.games.find(item => item.id === element.dataset.id);
      await patch('/api/games/' + encodeURIComponent(game.id),{maintenance:!game.maintenance});
      await loadWorkspace(); notice('Sample game configuration updated.');
    }
    if (action === 'operator-status' && can('operators:write')) {
      const operator = state.data.operators.find(item => item.id === element.dataset.id);
      await patch('/api/operators/' + encodeURIComponent(operator.id),{status:operator.status === 'enabled' ? 'disabled' : 'enabled'});
      await loadWorkspace(); notice('Sample operator status updated.');
    }
  });
});

document.addEventListener('change',event => {
  const element = event.target;
  if (element.id === 'role-switch') runAction(element,() => switchRole(element.value));
  if (element.id === 'ledger-operator') { state.filter.operator = element.value; renderPage(); }
  if (element.id === 'ledger-game') { state.filter.game = element.value; renderPage(); }
  if (element.id === 'release-operator') {
    const operator = state.data.operators.find(item => item.id === element.value);
    $('release-game').innerHTML = (operator?.games || []).map(id => `<option value="${escapeHTML(id)}">${escapeHTML(gameName(id))}</option>`).join('');
  }
});

document.addEventListener('submit',event => {
  const form = event.target;
  if (!['operator-form','release-form','game-settings-form','finance-profile-form','finance-invoice-form'].includes(form.id)) return;
  event.preventDefault();
  if (!form.reportValidity()) return;
  const values = new FormData(form);
  const submit = form.querySelector('[type=submit]');
  $('form-error').textContent = '';
  runAction(submit,async () => {
    if (form.id === 'finance-profile-form') {
      const n=key=>Number(values.get(key));
      await patch('/api/finance/profile',{operator_id:values.get('operator_id'),bill_to:String(values.get('bill_to')||'').trim(),billing_email:String(values.get('billing_email')||'').trim(),billing_address:String(values.get('billing_address')||'').trim(),currency:'IDR',setup_fee:n('setup_fee'),monthly_fee:n('monthly_fee'),usage_fee:n('usage_fee'),tax_bps:n('tax_bps'),due_days:n('due_days'),revision:n('revision')});
    } else if (form.id === 'finance-invoice-form') {
      await post('/api/finance/invoices',{operator_id:values.get('operator_id'),billing_month:values.get('billing_month')});
    } else if (form.id === 'game-settings-form') {
      const minBet=Number(values.get('min_bet')),maxBet=Number(values.get('max_bet'));
      if(!Number.isSafeInteger(minBet)||!Number.isSafeInteger(maxBet)||minBet<1||maxBet>100000000||minBet>maxBet)throw new Error('Check the VCOIN limits. Minimum must not exceed maximum.');
      await patch('/api/operator-game-settings',{operator_id:values.get('operator_id'),game_id:values.get('game_id'),revision:Number(values.get('revision')),enabled:values.has('enabled'),maintenance:values.has('maintenance'),min_bet:minBet,max_bet:maxBet,currency:'VCOIN'});
    } else if (form.id === 'operator-form') {
      const games = values.getAll('games');
      if (!games.length) throw new Error('Choose at least one game for this sample operator.');
      await post('/api/operators',{name:String(values.get('name') || '').trim(),games,currency:'VCOIN'});
    } else await post('/api/release-requests',{operator_id:values.get('operator_id'),game_id:values.get('game_id')});
    $('workspace-dialog').close();
    await loadWorkspace();
    notice(form.id === 'operator-form' ? 'Sample operator created.' : form.id === 'game-settings-form' ? 'Per-operator game settings saved.' : form.id === 'finance-profile-form' ? 'Demo billing profile saved.' : form.id === 'finance-invoice-form' ? 'Demo invoice draft created.' : 'Sample release request created.');
  });
});

window.addEventListener('hashchange',() => {
  if (state.identity && ROUTES[location.hash.slice(1)]) { state.page = location.hash.slice(1); renderPage(); }
});

renderRoleCards();
loadSession();
