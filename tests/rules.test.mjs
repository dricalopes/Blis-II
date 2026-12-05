import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { attachment, parseChat, unpack } from '../site/import.mjs';
import { evaluate, retainNotesForUnchangedRoles, validCpf } from '../site/rules.mjs';

const read = path => readFileSync(new URL('../site/' + path,import.meta.url));
const sample = parseChat(read('whatsapp_demo.txt').toString());
const files = await Promise.all(JSON.parse(read('docs/manifest.json')).map(async ({name,sha256}) => {
  const f = await attachment(name,read('docs/' + name));
  if (sha256) assert.equal(f.hash,sha256);
  return f;
}));
const roles = {advogado:'Dra. Lima', cartório:'Cartório Exemplo'};
const today = Date.UTC(2026,11,8);
const run = (chat = sample, options = {}) => evaluate(chat,roles,files,{today,...options});
const modify = (n,needle,value) => sample.map(m => m.id === n ? {...m,text:m.text.replace(needle,value)} : m);

test('Android e iOS: metadados, mensagens multilinha, segundos, AM/PM, anexos e mensagens do sistema', () => {
  assert.equal(sample.length,17);
  assert.deepEqual(sample[8].files,['minuta-rascunho.pdf']);
  const ios = parseChat('\u200e[01/12/26, 10:30:00 AM] Irene: Solicito envio dos documentos.\nSegunda linha\n[01/12/26, 2:01:15 PM] Ofício: <attached: 00001-doc.pdf>\n[01/12/26, 3:00:00 PM] Aviso do sistema');
  assert.deepEqual(ios.map(m => [m.author,m.time,m.files]),[
    ['Irene','01/12/26 10:30',[]],['Ofício','01/12/26 14:01',['00001-doc.pdf']],['','01/12/26 15:00',[]]
  ]);
  assert.match(ios[0].text,/Segunda linha/);
  assert.match(evaluate(ios,{advogado:'Irene',cartório:'Ofício'}).summary,/falta resposta/);
});

test('Governança: a resposta da contraparte vincula duas fontes; compromisso não cumprido vence', () => {
  const done = run().steps[0];
  assert.equal(done.status,'concluído');
  assert.deepEqual(done.done[1].evidence.map(e => e.message),[1,2]);
  assert.match(run(sample.slice(0,4)).steps[0].missing[0].text,/vencido/);
});

test('Corrigir um papel preserva os registros do participante cujo papel não mudou', () => {
  const chat = parseChat('01/12/2026 09:00 - Ana: Documento enviado.\n01/12/2026 10:00 - Bruno: Recebido.\n01/12/2026 11:00 - Cartório: Recebido.');
  const notes = {1:[{type:'envio',documento:'matrícula'}],2:[{type:'resposta',assunto:'matrícula'}]};
  const before = {advogado:'Ana',cartório:'Bruno'};
  assert.deepEqual(retainNotesForUnchangedRoles(chat,notes,before,{advogado:'Ana',cartório:'Cartório'}),{1:notes[1]});
  assert.deepEqual(retainNotesForUnchangedRoles(chat,notes,before,{advogado:'Bruno',cartório:'Ana'}),{});
});

test('Documentos: envio não equivale a revisão, e a regra de atualização é ajustável', () => {
  assert.equal(run().steps[1].status,'concluído');
  assert.match(run(sample.slice(0,3)).steps[1].missing[0].text,/falta revisão/);
  assert(run(sample,{rules:{matrícula:1}}).steps[1].missing.some(i => i.text.includes('desatualizado')));
});

test('Orçamento: cartório responde após receber valores e uma base divergente bloqueia', () => {
  assert.equal(run().steps[2].status,'concluído');
  assert.equal(run(modify(5,'base=200.000,00','base=300.000,00')).steps[2].status,'bloqueado');
});

test('Registrar percentuais de partilha não apaga a base reconhecida na mesma mensagem', () => {
  const chat = modify(3,sample[2].text,'O valor total da partilha é R$ 200.000,00.');
  const notes = {3:[{type:'referência',Partilha:'50%/50%'}]};
  assert.equal(run(chat,{notes}).steps[2].status,'concluído');
  notes[3].push({type:'partilha',base:'300.000,00'});
  assert.equal(run(chat,{notes}).steps[2].status,'bloqueado');
});

test('Guias: duas guias, data de pagamento e baixa por guia são evidências distintas', () => {
  assert.match(run(sample.slice(0,7)).steps[3].missing[0].text,/falta baixa/);
  assert.match(run().steps[3].done[1].text,/03\/12\/2026 · no prazo/);
  assert.equal(run(modify(7,'valor=200,00','valor=100,00')).steps[3].status,'bloqueado');
});

test('Minutas: compara conteúdo e não transfere aprovação para outro hash ou versão', () => {
  const result = run();
  assert.equal(result.final.versão,'V2');
  assert(result.steps[4].done.some(i => i.text === 'Matrícula: 12.354 → 12.345'));
  assert(result.steps[4].done.some(i => /SHA-256 [a-f0-9]{64}/.test(i.text)));
  const mismatch = run(modify(12,'Aprovação: versão=V2','Aprovação: versão=V1'));
  assert.equal(mismatch.steps[4].status,'bloqueado');
  assert.equal(mismatch.final,null);
});

test('Agendamento: requer os dois aceites e a mesma versão aprovada', () => {
  assert.match(run(sample.slice(0,14)).steps[5].missing[0].text,/cartório/);
  assert.equal(run(modify(15,'versão=V2','versão=V1')).steps[5].status,'bloqueado');
  assert.match(run(modify(13,'07/12/2026 14:30','31/12/2026 25:30')).steps[5].missing[0].text,/DD\/MM\/AAAA/);
  assert(run(modify(13,'06/12/2026 17:00','04/12/2026 17:00')).steps[5].missing.some(i => /vencido/.test(i.text)));
  assert.equal(run().steps[5].status,'concluído');
});

test('Painel: etapa concluída, pendências e resumo da escritura', () => {
  const result = run(sample.slice(0,16));
  assert.match(result.steps[6].done[0].text,/6 de 6/);
  assert.match(result.summary,/Escritura: inconsistências e erros materiais — bloqueado/);
  assert.match(run(sample.slice(0,7)).summary,/falta baixa/);
});

test('Escritura: matrícula incorreta tem evidência do PDF, minuta e registro; correção resolve', () => {
  const result = run(sample.slice(0,16));
  const blocked = result.steps[7];
  assert.equal(blocked.status,'bloqueado');
  assert(blocked.issues.every(i => i.severity === 'material'));
  assert.equal(blocked.issues.length,1);
  assert.deepEqual(blocked.issues.flatMap(i => i.evidence.map(e => e.arquivo)),
    ['escritura-recebida.pdf','minuta-revisada.pdf','matricula-demo.pdf']);
  assert.equal(result.summary.split(blocked.issues[0].text).length - 1,1);
  assert.match(result.summary,/Fontes: mensagem #11 \/ minuta-revisada\.pdf · mensagem #4 \/ matricula-demo\.pdf/);
  assert.equal(run().steps[7].status,'concluído');
  assert(validCpf('529.982.247-25'));
  assert(!validCpf('529.982.247-24'));
  assert(!validCpf('111.111.111-11'));
  const notes = {17:[{type:'escritura',arquivo:'escritura-corrigida.pdf','CPF 1':'529.982.247-24'}]};
  assert(run(sample,{notes}).steps[7].issues.some(i => /dígitos verificadores/.test(i.text)));
});

test('Escritura mantém inconsistências distintas para valores de referência diferentes', () => {
  const notes = {3:[{type:'referência',Matrícula:'12.999'}]};
  const issues = run(sample.slice(0,16),{notes}).steps[7].issues;
  assert.equal(issues.length,2);
  assert(issues.some(i => i.text.includes('12.999') && i.evidence.some(e => e.message === 3)));
  assert(issues.some(i => i.text.includes('12.345') && i.evidence.length === 3));
});

test('Complementar campos da escritura mantém o PDF e não mistura arquivos distintos', () => {
  const notes = {17:[{type:'escritura',Cartório:'Cartório Exemplo'}]};
  const step = run(sample,{notes}).steps[7];
  assert.equal(step.status,'concluído');
  assert.equal(step.done[0].evidence[0].arquivo,'escritura-corrigida.pdf');

  notes[17].push({type:'escritura',Matrícula:'12.345'}, {type:'escritura',arquivo:'escritura-recebida.pdf'});
  const replaced = run(sample,{notes}).steps[7];
  assert.equal(replaced.status,'bloqueado');
  assert.equal(replaced.issues[0].evidence[0].arquivo,'escritura-recebida.pdf');
});

test('Percentuais de partilha são comparados pelo valor, na ordem das partes', () => {
  const notes = {17:[{type:'escritura',Partilha:'50,00%/50,00%'}]};
  assert.equal(run(sample,{notes}).steps[7].status,'concluído');
  notes[17][0].Partilha = '50,01%/49,99%';
  assert(run(sample,{notes}).steps[7].issues.some(i => i.text.startsWith('Partilha:')));
});

test('Partilha aceita e, x, × e ponto e vírgula, inclusive na transcrição estruturada', () => {
  for (const Partilha of ['50% e 50%','50% x 50%','50% × 50%','50%; 50%']) {
    assert.equal(run(sample,{notes:{17:[{type:'escritura',Partilha}]}}).steps[7].status,'concluído',Partilha);
  }
  const structured = modify(17,'Escritura: arquivo=escritura-corrigida.pdf',
    'Escritura: Partilha=50%; 50%; arquivo=escritura-corrigida.pdf');
  assert.equal(run(structured).steps[7].status,'concluído');
  assert(run(sample,{notes:{17:[{type:'escritura',Partilha:'51% e 49%'}]}}).steps[7].issues
    .some(i => i.text.startsWith('Partilha:') && i.text.includes('≠')));
});

test('Partilha preserva parcelas com pontuação e bloqueia totais incorretos ou tokens inválidos', () => {
  const deed = Partilha => modify(17,'Escritura: arquivo=escritura-corrigida.pdf',
    'Escritura: Partilha=' + Partilha + '; arquivo=escritura-corrigida.pdf');
  assert.equal(run(deed('50%; 50%.')).steps[7].status,'concluído');
  for (const input of ['50%; 50%; 10%.','50%; 50%; inválido.','50%; ; 50%.','50%; 49,999999999999999999%.']) {
    const step = run(deed(input)).steps[7];
    assert.equal(step.status,'bloqueado',input);
    assert(step.issues.some(i => i.text === 'Partilha: informe percentuais válidos que somem 100%.'));
  }
});

test('Partilha aceita ponto e vírgula, ponto ou vírgula no fim, mas não separadores incompletos', () => {
  const deed = Partilha => modify(17,'Escritura: arquivo=escritura-corrigida.pdf',
    'Escritura: arquivo=escritura-corrigida.pdf; Partilha=' + Partilha);
  for (const input of ['50%; 50%;','50%; 50%; ;','50%/50%.','50%/50%,']) {
    assert.equal(run(deed(input)).steps[7].status,'concluído',input);
  }
  for (const input of ['50%; 50%; inválido;','50%; ; 50%;','50%/50%/','50% e 50% e',
    '50% x 50% x','50% × 50% ×','50%/50%/;','50%/50%!','50%/50%?']) {
    const step = run(deed(input)).steps[7];
    assert.equal(step.status,'bloqueado',input);
    assert(step.issues.some(i => i.text.startsWith('Partilha:')));
  }
});

test('Escritura aceita fonte independente registrada após sua entrega', () => {
  const chat = modify(13,'; Cartório=Cartório Exemplo','');
  assert(run(chat).steps[7].missing.some(i => i.text.startsWith('Cartório: falta fonte independente')));
  const afterDelivery = parseChat('09/12/2026 09:00 - Dra. Lima: Confirmo o cartório na certidão.')[0];
  const source = {...afterDelivery,id:18};
  const notes = {18:[{type:'referência',Cartório:'Cartório Exemplo'}]};
  const step = run([...chat,source],{notes}).steps[7];
  assert.equal(step.status,'concluído');
  assert(step.done.find(i => i.text.startsWith('Cartório:')).evidence.some(e => e.message === 18));
});

test('Escritura não serve de fonte independente, mesmo se for reenviada com outro nome', () => {
  const chat = modify(13,'; Cartório=Cartório Exemplo','');
  const source = {...parseChat('09/12/2026 09:00 - Dra. Lima: Reenvio a escritura.')[0],id:18};
  const deed = files.find(f => f.name === 'escritura-corrigida.pdf');
  const renamed = {...deed,name:'reenvio.pdf'};
  for (const arquivo of [deed.name,renamed.name]) {
    const notes = {18:[{type:'referência',arquivo,Cartório:'Cartório Exemplo'}]};
    const step = evaluate([...chat,source],roles,[...files,renamed],{today,notes}).steps[7];
    assert.equal(step.status,'em andamento');
    assert(step.missing.some(i => i.text.startsWith('Cartório: falta fonte independente')));
  }
});

test('Escritura não é comparada com uma minuta aprovada que tem os mesmos bytes', () => {
  const deed = files.find(f => f.name === 'escritura-corrigida.pdf');
  const inputs = files.map(f => f.name === 'minuta-revisada.pdf' ? {...deed,name:f.name} : f);
  const step = evaluate(sample,roles,inputs,{today}).steps[7];
  assert.equal(step.status,'em andamento');
  assert(step.missing.some(i => i.text === 'A minuta final não pode ser o mesmo arquivo da escritura.'));
});

test('ZIP com exportação e anexo armazenado: conteúdo mantém os bytes; ZIP inválido é rejeitado', async () => {
  const entries = [['case/_chat.txt','[1/12/26, 09:01:00] Ana: Olá!'],['case/recibo.txt','dados fictícios']];
  let offset = 0;
  const headers = [], directory = [];
  for (const [name,value] of entries) {
    const filename = Buffer.from(name), data = Buffer.from(value);
    const local = Buffer.alloc(30), central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(filename.length,26);
    central.writeUInt32LE(0x02014b50); central.writeUInt32LE(data.length,20); central.writeUInt32LE(data.length,24);
    central.writeUInt16LE(filename.length,28); central.writeUInt32LE(offset,42);
    headers.push(local,filename,data); directory.push(central,filename);
    offset += local.length + filename.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length,8); end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(offset,16);
  const bundle = await unpack(new File([...headers,...directory,end],'case.zip'));
  assert.equal(bundle.name,'_chat.txt');
  assert.equal(new TextDecoder().decode(bundle.entries[0].bytes),'dados fictícios');
  await assert.rejects(unpack(new File(['short'],'broken.zip')), /ZIP inválido/);
});
