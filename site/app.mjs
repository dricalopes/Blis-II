import { dayPt, evaluate, firstBatch, scenes, parseChat } from './rules.mjs';

const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
const approvals = new Set();
const completed = new Set();
let index = 0;
let frontier = 0;
let state;
let docs;
let messages;
let aiRequest = 0;

function refs(ids) {
  return '<div class="refs" aria-label="Fontes">' + ids.map(id => {
    const doc = docs.find(item => 'doc-' + item.key === id);
    return '<a href="#' + id + '">' + (doc ? esc(doc.name) + ' · p. ' + doc.page : 'Mensagem ' + id.slice(1)) + '</a>';
  }).join('') + '</div>';
}
function go(step) {
  index = step;
  frontier = Math.max(frontier, index);
  aiRequest++;
  $('ai-result').textContent = '';
  $('ai').disabled = false;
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
  $('items').innerHTML = state.checklist.map(({name, state: label, source}) => '<li>' + esc(name) + ' — <a href="#m' + source + '">' + esc(label) + '</a></li>').join('');
  $('message-count').textContent = '· ' + state.chat.length + (state.chat.length === 1 ? ' mensagem' : ' mensagens');
  $('messages').innerHTML = state.chat.map(({id, day, time, author, body}) => '<li id="m' + id + '" tabindex="-1"><span class="meta">#' +
    id + ' · ' + dayPt(day) + ' ' + time + ' · <strong>' + esc(author) + '</strong></span><p>' + esc(body) + '</p></li>').join('');
  renderDocs();
  renderFinance();
}
function renderDocs() {
  $('comparison').hidden = !state.documents.length;
  if (!state.documents.length) return;
  const latest = state.minutes.at(-1);
  const basis = state.minutes.find(doc => doc.key === 'v2');
  const columns = latest && latest !== basis ? [basis, latest] : [latest].filter(Boolean);
  const table = latest ? '<div class="table-wrap"><table><caption>Cláusula 4, página 2 · comparação com o acordo e a matrícula</caption>' +
    '<thead><tr><th>Campo</th><th>Valor de referência</th>' + columns.map(doc => '<th>' + esc(doc.name) + '</th>').join('') + '</tr></thead><tbody>' +
    latest.differences.map((item, i) => '<tr><th scope="row">' + item.field + '</th><td><a href="#' + item.source + '">' + esc(item.expected) +
      '</a></td>' + columns.map(doc => '<td' + (doc.differences[i].differs ? ' class="error"' : '') + '><a href="docs/' + doc.file +
      '#page=' + doc.page + '" target="_blank" rel="noopener">' + esc(doc.differences[i].actual) + '</a>' +
      (doc.differences[i].differs ? ' · diverge' : '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' : '';
  const documentList = state.documents.map(doc => {
    const record = state.minutes.find(item => item.key === doc.key);
    return '<div class="doc" id="doc-' + doc.key + '"><strong>' + esc(doc.name) + '</strong>' + (record ? ' · ' + esc(record.status) : '') +
      '<p><a target="_blank" rel="noopener" href="docs/' + doc.file + '#page=' + doc.page +
      '">Abrir PDF na p. ' + doc.page + '</a> · <a href="#m' + doc.message + '">Mensagem de origem #' + doc.message +
      '</a></p><code>SHA-256 ' + doc.hash + '</code></div>';
  }).join('');
  $('comparison').innerHTML = '<p class="eyebrow">CONFERÊNCIA DE ARQUIVOS</p><h2 id="comparison-title">Versões e evidências</h2>' + table + documentList +
    (latest?.status === 'aguarda aprovação' ? '<button id="approve" type="button">Aprovar este arquivo (' + esc(latest.key.toUpperCase()) +
      ')</button>' : '');
  $('approve')?.addEventListener('click', () => { approvals.add(latest.hash); render(); $('next').focus(); });
}
function renderFinance() {
  const {guide} = state;
  $('finance').hidden = !guide;
  if (!guide) return;
  $('finance').innerHTML = '<p class="eyebrow">EMOLUMENTOS FICTÍCIOS</p><h2 id="finance-title">Guia ' + esc(guide.id) +
    ' · R$ 1.200,00</h2><p><a href="#m15">Vencimento da guia: ' + dayPt(guide.due) + '</a>' +
    (guide.alert ? ' · ' + esc(guide.alert) : '') + '</p><p>Comprovante: ' +
    (guide.receipt ? '<a href="#m17">recebido</a>' : 'não recebido') + ' · Baixa: ' +
    (guide.cleared ? '<a href="#m19">confirmada pelo tabelionato</a>' : 'não confirmada') + '</p>';
}

async function analyze() {
  const token = ++aiRequest;
  const local = 'Simulação (sem Amazon Bedrock): ' + state.points;
  $('ai').disabled = true;
  $('ai-result').textContent = 'Consultando…';
  try {
    const { api } = await import('./api-config.js');
    if (!api) throw new Error('Análise remota não configurada');
    const response = await fetch(api, {method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({scene:index + 1, count:state.chat.length}), signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw new Error('API indisponível');
    const {summary} = await response.json();
    if (typeof summary !== 'string' || !summary) throw new Error('Resposta inválida');
    if (token === aiRequest) $('ai-result').textContent = 'Amazon Bedrock · sugestão: ' + summary;
  } catch {
    if (token === aiRequest) $('ai-result').textContent = local;
  } finally {
    if (token === aiRequest) $('ai').disabled = false;
  }
}
async function init() {
  const [chat, manifest] = await Promise.all(['whatsapp_demo.txt', 'docs/manifest.json'].map(path => fetch(path)));
  if (!chat.ok || !manifest.ok) throw new Error('Fontes indisponíveis');
  messages = parseChat(await chat.text());
  docs = await manifest.json();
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
  $('reset').addEventListener('click', () => { approvals.clear(); completed.clear(); frontier = 0; go(0); window.scrollTo(0, 0); });
  $('ai').addEventListener('click', analyze);
  document.querySelector('main').addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#m"]');
    if (anchor && /^#m\d+$/.test(anchor.hash)) {
      $('sources').open = true;
      document.getElementById(anchor.hash.slice(1))?.focus();
    }
  });
  render();
}
init().catch(() => { $('scene').textContent = 'Não foi possível abrir as fontes da demonstração. Use um servidor HTTP local.'; });
