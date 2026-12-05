import { attachment, parseChat, unpack } from './import.mjs';
import { defaults, evaluate, retainNotesForUnchangedRoles, types } from './rules.mjs';

const $ = id => document.getElementById(id);
const el = (tag, text, className) => Object.assign(document.createElement(tag), {textContent:text ?? '', className:className ?? ''});
const roles = () => ({advogado:$('lawyer').value, cartório:$('registry').value});
const day = iso => Date.parse(iso + 'T00:00:00Z');
let messages = [], files = [], notes = {}, activeRoles = null, sample = false, generation = 0, tray = [];
let rules = defaults, evaluated = Date.now(), presenterCode = '', aiRequest = 0;
const activeMessages = () => sample ? messages.slice(0, Number($('sample-stage').value)) : messages;
const notice = text => { $('notice').textContent = text; };
const field = id => $(id).value.trim();
const load = async url => {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Não foi possível ler ' + url);
  return response;
};

function reset() {
  ++generation;
  ++aiRequest;
  messages = []; files = []; notes = {}; activeRoles = null; sample = false; presenterCode = '';
  tray.forEach(url => URL.revokeObjectURL(url));
  tray = [];
  for (const id of ['steps','messages','records','record-fields']) $(id).replaceChildren();
  for (const id of ['report','code','message-id','import','attachments','other-rules']) $(id).value = '';
  for (const id of ['ai-result','copy-status','record-status']) $(id).textContent = '';
  for (const id of ['setup','workspace','clear','sample-tools','code-label']) $(id).hidden = true;
  $('case').textContent = 'Nenhuma conversa';
  $('marriage').value = defaults['certidão de casamento'];
  $('property').value = defaults.matrícula;
  $('sample-stage').value = '16';
  rules = defaults; evaluated = Date.now();
  for (const id of ['trail','register','settings']) $(id).open = false;
  notice('');
}

function start(chat, attachments, isSample) {
  messages = chat; files = attachments; sample = isSample;
  $('setup').hidden = $('clear').hidden = false;
  $('case').textContent = (sample ? 'DEMO-001 · ' : '') + messages.length + ' mensagens';
  $('today').value = sample ? '2026-12-08' : new Date().toLocaleDateString('sv-SE');
  evaluated = day($('today').value);
  const authors = [...new Set(messages.map(m => m.author).filter(Boolean))];
  for (const id of ['lawyer','registry']) {
    $(id).replaceChildren(new Option('Selecione o participante',''), ...authors.map(name => new Option(name,name)));
  }
  if (sample) {
    $('lawyer').value = 'Dra. Lima';
    $('registry').value = 'Cartório Exemplo';
    confirmRoles();
    notice('Exemplo fictício carregado. Use o seletor de recorte para comparar a escritura recebida e a corrigida.');
  } else notice('Conversa carregada localmente. Confirme quem representa a advocacia e o cartório.');
}

function confirmRoles() {
  const chosen = roles();
  if (!chosen.advogado || !chosen.cartório || chosen.advogado === chosen.cartório) {
    notice('Escolha dois participantes diferentes.');
    return;
  }
  if (activeRoles && (activeRoles.advogado !== chosen.advogado || activeRoles.cartório !== chosen.cartório))
    notes = retainNotesForUnchangedRoles(messages,notes,activeRoles,chosen);
  activeRoles = chosen;
  $('workspace').hidden = false;
  $('sample-tools').hidden = !sample;
  notice('Papéis confirmados. Registre em cada mensagem os fatos não reconhecidos.');
  render();
}

function fileLink(name) {
  const matches = files.filter(f => f.name === name);
  if (!matches.length || matches.some(f => f.hash !== matches[0].hash)) return null;
  const f = matches[0];
  if (!f.url) { f.url = URL.createObjectURL(f.blob); tray.push(f.url); }
  const link = el('a',name);
  link.href = f.url;
  if (/\.pdf$/i.test(name)) { link.target = '_blank'; link.rel = 'noopener'; }
  else link.download = name;
  return link;
}

function evidenceLinks(rows) {
  const links = el('span','','sources');
  const seen = new Set();
  for (const e of rows) {
    const key = e.message + ':' + (e.arquivo ?? '');
    if (seen.has(key)) continue;
    seen.add(key);
    const msg = el('a','Mensagem #' + e.message);
    msg.href = '#m' + e.message;
    msg.addEventListener('click', () => {
      $('trail').open = true;
      const source = $('m' + e.message);
      source?.focus();
    });
    if (links.childNodes.length) links.append(' · ');
    links.append(msg);
    const f = fileLink(e.arquivo);
    if (f) links.append(' / ', f);
  }
  return links;
}

function appendList(parent, title, rows, issues = false) {
  if (!rows.length) return;
  const wrap = document.createElement('details');
  if (issues) wrap.className = 'issues';
  wrap.open = title !== 'Concluído / registrado';
  wrap.append(el('summary', title + ' · ' + rows.length));
  const ul = el('ul');
  for (const r of rows) {
    const li = el('li', (issues ? 'Material · ' : '') + r.text);
    if (r.evidence.length) li.append(evidenceLinks(r.evidence));
    ul.append(li);
  }
  wrap.append(ul);
  parent.append(wrap);
}

function render() {
  if (!activeRoles) return;
  const current = activeMessages();
  const result = evaluate(current,activeRoles,files,{today:evaluated,rules,notes});
  const progress = result.steps.filter(s => s.status === 'concluído').length;
  $('progress').textContent = progress + ' de ' + result.steps.length + ' verificações concluídas';
  $('report').value = 'Minuta Certa · Resumo para conferência humana\n\n' + result.summary;
  $('copy-status').textContent = '';
  $('steps').replaceChildren(...result.steps.map((step,i) => {
    const card = el('article','','card');
    card.id = 'step-' + (i+1);
    const header = el('div','','heading');
    const number = el('span', String(i+1).padStart(2,'0'),'number');
    const title = el('h3');
    title.append(number,step.label);
    const badge = el('span',step.status,'pill');
    badge.dataset.status = step.status;
    header.append(title,badge);
    card.append(header);
    appendList(card,'Inconsistências',step.issues,true);
    appendList(card,'O que falta',step.missing);
    appendList(card,'Concluído / registrado',step.done);
    return card;
  }));
  $('messages').replaceChildren(...current.map(m => {
    const li = el('li');
    li.id = 'm' + m.id;
    li.tabIndex = -1;
    li.append(el('strong','#' + m.id + ' · ' + m.time + ' · ' + (m.author || 'Sistema') +
      (m.author === activeRoles.advogado ? ' (advocacia)' : m.author === activeRoles.cartório ? ' (cartório)' : '')));
    li.append(el('p',m.text,'message'));
    for (const filename of m.files) {
      const link = fileLink(filename);
      li.append(link ?? el('span','Anexo não disponível: ' + filename), ' ');
    }
    if ([activeRoles.advogado,activeRoles.cartório].includes(m.author)) {
      const button = el('button','Registrar desta mensagem');
      button.type = 'button';
      button.addEventListener('click', () => { $('register').open = true; $('message-id').value = m.id; $('kind').focus(); });
      li.append(button);
    }
    return li;
  }));
  $('records').replaceChildren(...Object.entries(notes).flatMap(([id,entries]) => entries.map((entry,i) => {
    const li = el('li','#' + id + ' · ' + entry.type + ' · ' + Object.values(entry).slice(1).join(' · '));
    const remove = el('button','Excluir');
    remove.type = 'button';
    remove.addEventListener('click', () => { entries.splice(i,1); if (!entries.length) delete notes[id]; render(); });
    li.append(remove);
    return li;
  })));
  $('message-id').max = current.length;
  renderEditor();
}

function renderEditor() {
  const keys = types[$('kind').value];
  $('record-fields').replaceChildren(...keys.map(key => {
    const label = el('label',key);
    const input = el('input');
    input.dataset.key = key;
    input.maxLength = 450;
    if (key === 'arquivo') input.setAttribute('list','known-files');
    label.append(input);
    return label;
  }));
  const choices = el('datalist');
  choices.id = 'known-files';
  choices.append(...[...new Set(files.map(f => f.name))].map(name => new Option(name)));
  $('record-fields').append(choices);
}

$('kind').replaceChildren(...Object.keys(types).map(key => new Option(key,key)));
$('kind').addEventListener('change',renderEditor);
$('confirm').addEventListener('click',confirmRoles);
$('clear').addEventListener('click',reset);
$('sample-stage').addEventListener('change',() => { ++aiRequest; $('ai-result').textContent = ''; render(); });
$('sample').addEventListener('click',async () => {
  reset();
  const ticket = generation;
  notice('Carregando o exemplo…');
  try {
    const [chat, manifest] = await Promise.all([load('whatsapp_demo.txt').then(r => r.text()),load('docs/manifest.json').then(r => r.json())]);
    const attachments = await Promise.all(manifest.map(async ({name,sha256}) => {
      const piece = await attachment(name, await load('docs/' + encodeURIComponent(name)).then(r => r.arrayBuffer()));
      if (sha256 && piece.hash !== sha256) throw new Error('Hash inválido para ' + name);
      return piece;
    }));
    if (ticket === generation) start(parseChat(chat),attachments,true);
  } catch (e) { if (ticket === generation) notice(e.message); }
});
$('import').addEventListener('change',async event => {
  const [input] = event.target.files;
  if (!input) return;
  reset();
  const ticket = generation;
  notice('Lendo a conversa nesta aba…');
  try {
    const bundle = await unpack(input);
    const chat = parseChat(new TextDecoder().decode(bundle.bytes));
    if (!chat.some(m => m.author)) throw new Error('Nenhuma mensagem reconhecida. Confira se o TXT é do WhatsApp e usa dia/mês/ano.');
    if (chat.length > 5000) throw new Error('A conversa excede 5.000 mensagens. Use um recorte autorizado.');
    const attachments = await Promise.all(bundle.entries.map(e => attachment(e.name,e.bytes)));
    if (ticket === generation) start(chat,attachments,false);
  } catch (e) { if (ticket === generation) notice(e.message); }
});
$('attachments').addEventListener('change', async event => {
  const added = [...event.target.files];
  event.target.value = '';
  const ticket = generation;
  try {
    if (added.length + files.length > 100 || [...added,...files.map(f => f.blob)].reduce((sum,f) => sum + f.size,0) > 20 * 1024 * 1024)
      throw new Error('Limite de anexos: 100 arquivos e 20 MB na aba.');
    const incoming = await Promise.all(added.map(async f => attachment(f.name,await f.arrayBuffer())));
    if (ticket !== generation) return;
    files.push(...incoming);
    render();
    notice(incoming.length + ' anexo(s) lido(s) nesta aba. Nomes duplicados com hashes diferentes não serão vinculados.');
  } catch (e) { if (ticket === generation) notice(e.message); }
});
$('apply-rules').addEventListener('click', () => {
  const when = day(field('today'));
  const parsed = [['certidão de casamento', field('marriage')],['matrícula',field('property')],
    ...field('other-rules').split('\n').filter(Boolean).map(line => line.split('='))];
  if (!Number.isFinite(when) || parsed.some(([name,value,...extra]) =>
    !name.trim() || extra.length || !/^\d+$/.test(value?.trim() ?? '') || Number(value) > 36500)) {
    notice('Informe uma data e regras no formato Documento=dias (0 a 36.500).'); return;
  }
  evaluated = when;
  rules = Object.fromEntries(parsed.map(([name,value]) => [name.trim().toLocaleLowerCase('pt-BR'),Number(value)]));
  render();
  notice('Data e regras locais atualizadas.');
});
$('save').addEventListener('click', () => {
  const id = Number(field('message-id'));
  const message = activeMessages().find(m => m.id === id);
  if (!message || !Object.values(activeRoles).includes(message.author)) {
    $('record-status').textContent = 'Selecione uma mensagem da advocacia ou do cartório.'; return;
  }
  const values = Object.fromEntries([...$('record-fields').querySelectorAll('input')].filter(i => i.value.trim()).map(i => [i.dataset.key,i.value.trim()]));
  if (!Object.keys(values).length) { $('record-status').textContent = 'Preencha pelo menos um campo.'; return; }
  (notes[id] ??= []).push({type:$('kind').value,...values});
  render();
  $('record-status').textContent = 'Evidência registrada nesta aba.';
});
$('copy').addEventListener('click',async () => {
  try { await navigator.clipboard.writeText($('report').value); $('copy-status').textContent = 'Resumo copiado.'; }
  catch { $('report').select(); $('copy-status').textContent = 'Seleção pronta. Copie com Ctrl+C.'; }
});
$('ai').addEventListener('click',async () => {
  if (!sample || !activeRoles) return;
  const token = ++aiRequest;
  try {
    if (!(await import('./api-config.js')).enabled) throw new Error();
    if (token !== aiRequest) return;
    const code = field('code') || presenterCode;
    if (!code) {
      $('code-label').hidden = false;
      $('code').focus();
      $('ai-result').textContent = 'Digite o código do apresentador e clique novamente.'; return;
    }
    $('ai-result').textContent = 'Consultando apenas o exemplo fictício…';
    const body = JSON.stringify({sampleThrough:activeMessages().length});
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
    if (token !== aiRequest) return;
    const hash = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
    const response = await fetch('/api/analisar',{method:'POST',body,headers:{
      'Content-Type':'application/json','x-demo-code':code,'x-amz-content-sha256':hash
    },signal:AbortSignal.timeout(12000)});
    if (token !== aiRequest) return;
    if (response.status === 401) {
      $('code').value = presenterCode = '';
      $('code-label').hidden = false;
      $('ai-result').textContent = 'Código inválido. O painel continua funcionando.'; return;
    }
    if (!response.ok) throw new Error();
    const {summary} = await response.json();
    if (token !== aiRequest) return;
    presenterCode = code;
    $('code').value = '';
    $('code-label').hidden = true;
    $('ai-result').textContent = 'Bedrock · sugestão não verificada: ' + summary;
  } catch { if (token === aiRequest) $('ai-result').textContent = 'IA indisponível. As verificações determinísticas continuam ativas.'; }
});
