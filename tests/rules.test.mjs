import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deadline, evaluate, firstBatch, scenes, parseChat } from '../site/rules.mjs';

const asset = path => readFileSync(new URL('../site/' + path, import.meta.url));
const chat = parseChat(asset('whatsapp_demo.txt').toString());
const docs = JSON.parse(asset('docs/manifest.json'));
const hash = key => docs.find(doc => doc.key === key).hash;
const approvals = new Set([hash('v2'), hash('v4')]);
const run = (i, count = scenes[i][1], approved = approvals, today = scenes[i][2]) =>
  evaluate(chat, docs, count, today, approved);

const expected = ['Aguarda tabelionato','Documentos pendentes','Faltam dois documentos','Vence em 2 dias',
  'Dossiê aceito','V2 aprovada internamente','V3 bloqueada','V4 revista e aprovada','Guia emitida',
  'Aguarda confirmação','Horário proposto','Averbação pendente'];

scenes.forEach(([name, count, today], index) => test(name, () => {
  const state = run(index);
  assert.equal(state.status, expected[index]);
  assert.equal(state.chat.length, count);
  assert(state.chat.every(message => message.day <= today));
  assert(state.refs.every(ref => ref.startsWith('doc-') ?
    state.documents.some(doc => 'doc-' + doc.key === ref) : state.chat.some(message => 'm' + message.id === ref)));
}));
test('Prazo rastreável, sem inventar data, e envio separado de aceite', () => {
  assert.equal(run(3).delivery, 'Vence em 2 dias');
  assert(run(3).refs.includes('m6'));
  assert.equal(run(3, 22).chat.at(-1).id, 6);
  assert.equal(deadline('2026-12-05'), 'sem prazo informado');
  assert.equal(deadline('2026-12-05', '2026-12-07', {ambiguous:true}), 'prazo a confirmar');
  assert.equal(deadline('2026-12-05', 'ambíguo'), 'prazo a confirmar');
  assert.equal(run(4, 7).status, 'Aguarda aceite');
  assert.equal(run(4, 7).delivery, null);
  assert.equal(run(4).checklist.filter(item => item.state === 'Aceito').length, 5);
});
test('Os PDFs têm hashes distintos e a aprovação não se transfere entre arquivos', () => {
  assert.equal(new Set(docs.map(doc => doc.hash)).size, 4);
  docs.forEach(doc => assert.equal(createHash('sha256').update(asset('docs/' + doc.file)).digest('hex'), doc.hash));
  assert.equal(run(5, 10, new Set()).status, 'V2 aguarda aprovação');
  assert(run(5).minutes[0].differences.every(item => !item.differs));
  const v3 = run(6, firstBatch[6], new Set([hash('v2')]));
  assert(!v3.chat.some(message => message.id === 12));
  assert.equal(v3.minutes.at(-1).approved, false);
  assert.equal(v3.minutes.at(-1).status, 'bloqueada');
  assert.deepEqual(v3.minutes.at(-1).differences.map(({expected,actual,source,differs}) => [expected,actual,source,differs]),
    [['50%/50%','60%/40%','m1',true],['12.345','12.354','doc-matricula',true]]);
  assert.match(run(6).term, /prazo a confirmar/);
  assert.equal(run(7, 14, new Set([hash('v2')])).status, 'V4 aguarda aprovação');
  assert.equal(run(7, firstBatch[7], new Set([hash('v2')])).status, 'V4 aguarda aprovação');
  assert.equal(run(7).minutes.at(-1).status, 'aprovada');
});
test('MC-01: comprovante, baixa e assinatura têm fontes e prazos distintos', () => {
  assert.deepEqual(run(8).guide, {id:'MC-01', due:'2026-12-14', receipt:false, cleared:false, alert:null});
  assert.equal(run(8, 16, approvals, '2026-12-12').guide.alert, 'Vence em 2 dias');
  assert.equal(run(9).guide.receipt, true);
  assert.equal(run(9).guide.cleared, false);
  assert.match(run(9).action, /confirm/);
  assert.match(run(9).term, /Não recomendar novo pagamento/);
  assert.equal(run(10).guide.cleared, true);
  assert.equal(run(10).guide.alert, null);
  assert.match(run(10).term, /14\/12, 17h/);
  assert.equal(run(11, 21).status, 'Horário confirmado');
  assert.match(run(11).points, /Ainda não há prova da averbação/);
});
