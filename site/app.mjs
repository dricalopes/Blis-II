import { dayPt, evaluate, firstBatch, scenes, parseChat } from './rules.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const approvals = new Set();
const completed = new Set();
const progressKey = 'minuta-certa:demo-001:v1';
const presenterCodeKey = 'minuta-certa:presenter-code';
let index = 0;
let frontier = 0;
let state;
let docs;
let messages;
let aiRequest = 0;

function evidenceLink(href, label) {
  return '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + '</a>';
}
const messageLink = (id, label) => evidenceLink('?mensagem=' + id, label);
const documentLink = (doc, label) => evidenceLink('docs/' + doc.file + '#page=' + doc.page, label);

function referenceLink(id, label) {
  const doc = docs.find(item => 'doc-' + item.key === id);
  return doc ? documentLink(doc, label ?? doc.name + ' · p. ' + doc.page) : messageLink(id.slice(1), label ?? 'Mensagem ' + id.slice(1));
}
function refs(ids) {
  return '<div class="refs" aria-label="Fontes">' + ids.map(id => referenceLink(id)).join('') + '</div>';
}
function restoreProgress() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(progressKey));
    const valid = step => Number.isInteger(step) && step >= 0 && step < scenes.length;
    if (!saved || !valid(saved.index) || !valid(saved.frontier) || saved.index > saved.frontier ||
      !Array.isArray(saved.completed) || !Array.isArray(saved.approvals)) return;
    index = saved.index;
    frontier = saved.frontier;
    saved.completed.filter(step => valid(step) && step <= frontier && firstBatch[step]).forEach(step => completed.add(step));
    saved.approvals.filter(hash => docs.some(doc => doc.key !== 'matricula' && doc.hash === hash)).forEach(hash => approvals.add(hash));
  } catch {}
}
function saveProgress() {
  try {
    sessionStorage.setItem(progressKey, JSON.stringify({index, frontier, completed:[...completed], approvals:[...approvals]}));
  } catch {}
}
function go(step, save = true) {
  index = step;
  frontier = Math.max(frontier, index);
  if (save) saveProgress();
  aiRequest++;
  $('ai-result').textContent = '';
  $('ai').disabled = false;
  $('ai-code-form').hidden = true;
  $('ai-code').value = '';
  render();
}
function render() {
  const [title, ceiling, clock] = scenes[index];
  const count = !completed.has(index) && firstBatch[index] ? firstBatch[index] : ceiling;
  state = evaluate(messages, docs, count, clock, approvals);
  const latest = state.minutes.at(-1);
  $('clock').textContent = dayPt(clock);
  $('scenes').innerHTML = scenes.map(([name], position) => '<li><button type="button" data-step="' + position + '" ' +
    (position === index ? 'aria-current="step"' : '') + (position > frontier ? ' disabled' : '') + '><span class="step">' +
    String(position + 1).padStart(2, '0') + '</span> ' + esc(name) + '</button></li>').join('');
  $('scene').innerHTML = '<p class="eyebrow">CENA ' + String(index + 1).padStart(2, '0') + ' / 12</p><h2 id="scene-title">' + esc(title) +
    '</h2><span class="status ' + (/Vence|bloqueada/.test(state.status) ? 'warning' : '') + '" aria-label="Estado: ' + esc(state.status) + '">' +
    esc(state.status) + '</span><dl class="facts"><div class="fact"><dt>O painel aponta</dt><dd>' + esc(state.points) +
    '</dd></div><div class="fact"><dt>Prazo</dt><dd>' + esc(state.term) + '</dd></div><div class="fact"><dt>Próxima ação</dt><dd>' +
    esc(state.action) + '</dd></div></dl>' + refs(state.refs);
  const paused = count !== ceiling;
  $('prev').disabled = index === 0;
  const approvalMissing = [5,7].includes(index) && latest?.status !== 'aprovada';
  $('next').disabled = approvalMissing || (!paused && index === scenes.length - 1);
  $('next').textContent = approvalMissing ? 'Aprove o arquivo abaixo para avançar' :
    paused ? 'Importar mensagem seguinte →' : index === scenes.length - 1 ? 'Fim da demonstração' : 'Importar próxima cena →';
  $('checklist').hidden = !state.checklist.length;
  $('items').innerHTML = state.checklist.map(({name, state: label, source}) => '<li>' + esc(name) + ' — ' + messageLink(source, label) + '</li>').join('');
  $('message-count').textContent = '· ' + state.chat.length + (state.chat.length === 1 ? ' mensagem' : ' mensagens');
  $('messages').innerHTML = state.chat.map(message => '<li id="m' + message.id + '">' + messageBody(message) + '</li>').join('');
  renderDocs();
  renderFinance();
}
function messageBody({id, day, time, author, body}) {
  return '<span class="meta">#' + id + ' · ' + dayPt(day) + ' ' + time + ' · <strong>' + esc(author) +
    '</strong></span><p>' + esc(body) + '</p>';
}
function renderMessageSource(id) {
  const message = messages.find(item => String(item.id) === id);
  document.title = 'Mensagem de origem · Minuta Certa';
  document.querySelector('main').innerHTML = '<section class="card panel" aria-labelledby="source-title"><p class="eyebrow">' +
    'DEMO-001 / CONVERSA SINTÉTICA</p><h1 id="source-title">Mensagem de origem</h1>' +
    (message ? '<blockquote id="m' + message.id + '">' + messageBody(message) + '</blockquote>' : '<p>Mensagem não encontrada.</p>') +
    '<p class="meta">O painel permanece aberto na aba de origem.</p></section>';
  document.querySelector('.top a[href="#governanca"]').href = './#governanca';
}
function renderDocs() {
  $('comparison').hidden = !state.documents.length;
  if (!state.documents.length) return;
  const latest = state.minutes.at(-1);
  const basis = state.minutes.find(doc => doc.key === 'v2');
  const columns = latest && latest !== basis ? [basis, latest] : [latest].filter(Boolean);
  const table = latest ? '<div class="table-wrap"><table><caption>Cláusula 4, página 2 · comparação com o acordo e a matrícula</caption>' +
    '<thead><tr><th>Campo</th><th>Valor de referência</th>' + columns.map(doc => '<th>' + esc(doc.name) + '</th>').join('') + '</tr></thead><tbody>' +
    latest.differences.map((item, i) => '<tr><th scope="row">' + item.field + '</th><td>' + referenceLink(item.source, item.expected) + '</td>' +
      columns.map(doc => '<td' + (doc.differences[i].differs ? ' class="error"' : '') + '>' + documentLink(doc, doc.differences[i].actual) +
      (doc.differences[i].differs ? ' · diverge' : '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '';
  const documentList = state.documents.map(doc => {
    const record = state.minutes.find(item => item.key === doc.key);
    return '<div class="doc" id="doc-' + doc.key + '"><strong>' + esc(doc.name) + '</strong>' + (record ? ' · ' + esc(record.status) : '') +
      '<p>' + documentLink(doc, 'Abrir PDF na p. ' + doc.page) + ' · ' + messageLink(doc.message, 'Mensagem de origem #' + doc.message) +
      '</p><code>SHA-256 ' + doc.hash + '</code></div>';
  }).join('');
  $('comparison').innerHTML = '<p class="eyebrow">CONFERÊNCIA DE ARQUIVOS</p><h2 id="comparison-title">Versões e evidências</h2>' + table + documentList +
    (latest?.status === 'aguarda aprovação' ? '<button id="approve" type="button">Aprovar este arquivo (' + esc(latest.key.toUpperCase()) +
      ')</button>' : '');
  $('approve')?.addEventListener('click', () => { approvals.add(latest.hash); saveProgress(); render(); $('next').focus(); });
}
function renderFinance() {
  const {guide} = state;
  $('finance').hidden = !guide;
  if (!guide) return;
  $('finance').innerHTML = '<p class="eyebrow">EMOLUMENTOS FICTÍCIOS</p><h2 id="finance-title">Guia ' + esc(guide.id) +
    ' · R$ 1.200,00</h2><p>' + messageLink(15, 'Vencimento da guia: ' + dayPt(guide.due)) +
    (guide.alert ? ' · ' + esc(guide.alert) : '') + '</p><p>Comprovante: ' +
    (guide.receipt ? messageLink(17, 'recebido') : 'não recebido') + ' · Baixa: ' +
    (guide.cleared ? messageLink(19, 'confirmada pelo tabelionato') : 'não confirmada') + '</p>';
}

function showCodeForm(message) {
  $('ai-result').textContent = message;
  $('ai-code-form').hidden = false;
  $('ai-code').focus();
}

function storePresenterCode(code) {
  try {
    if (code) sessionStorage.setItem(presenterCodeKey, code);
    else sessionStorage.removeItem(presenterCodeKey);
  } catch {}
}

async function analyze(submittedCode) {
  const token = ++aiRequest;
  const local = 'Simulação (sem Amazon Bedrock): ' + state.points;
  $('ai').disabled = true;
  $('ai-result').textContent = 'Consultando…';
  try {
    const { enabled } = await import('./api-config.js');
    if (token !== aiRequest) return;
    if (enabled !== true) throw new Error('Análise remota não configurada');
    let code = submittedCode;
    try { code ??= sessionStorage.getItem(presenterCodeKey); } catch {}
    if (!code) {
      showCodeForm('Digite o código do apresentador para usar o Amazon Bedrock.');
      return;
    }
    $('ai-code-form').hidden = true;
    const body = JSON.stringify({scene:index + 1, count:state.chat.length});
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (token !== aiRequest) return;
    const response = await fetch('/api/analisar', {method:'POST', headers:{
      'Content-Type':'application/json', 'x-demo-code':code, 'x-amz-content-sha256':hash
    }, body, signal:AbortSignal.timeout(12000)});
    if (token !== aiRequest) return;
    if (response.status === 401) {
      storePresenterCode(null);
      showCodeForm('Código do apresentador inválido. Tente novamente; o painel continua funcionando sem IA.');
      return;
    }
    if (!response.ok) throw new Error('API indisponível');
    const {summary} = await response.json();
    if (typeof summary !== 'string' || !summary) throw new Error('Resposta inválida');
    if (token === aiRequest) {
      storePresenterCode(code);
      $('ai-result').textContent = 'Amazon Bedrock · sugestão: ' + summary;
    }
  } catch {
    if (token === aiRequest) $('ai-result').textContent = local;
  } finally {
    if (token === aiRequest) $('ai').disabled = false;
  }
}
async function init() {
  const source = new URLSearchParams(location.search).get('mensagem');
  const [chat, manifest] = await Promise.all([fetch('whatsapp_demo.txt'), source === null ? fetch('docs/manifest.json') : null]);
  if (!chat.ok || (manifest && !manifest.ok)) throw new Error('Fontes indisponíveis');
  messages = parseChat(await chat.text());
  if (source !== null) {
    renderMessageSource(source);
    return;
  }
  docs = await manifest.json();
  restoreProgress();
  $('scenes').addEventListener('click', event => {
    const button = event.target.closest('button[data-step]');
    if (button && !button.disabled) go(Number(button.dataset.step));
  });
  $('prev').addEventListener('click', () => go(index - 1));
  $('next').addEventListener('click', () => {
    if (firstBatch[index] && !completed.has(index)) {
      completed.add(index);
      go(index);
    } else go(index + 1);
  });
  $('reset').addEventListener('click', () => {
    try { sessionStorage.removeItem(progressKey); } catch {}
    storePresenterCode(null);
    approvals.clear();
    completed.clear();
    frontier = 0;
    go(0, false);
    window.scrollTo(0, 0);
  });
  $('ai').addEventListener('click', () => analyze());
  $('ai-code-form').addEventListener('submit', event => {
    event.preventDefault();
    const code = $('ai-code').value.trim();
    $('ai-code').value = '';
    analyze(code);
  });
  render();
}
init().catch(() => { $('scene').textContent = 'Não foi possível abrir as fontes da demonstração. Use um servidor HTTP local.'; });
