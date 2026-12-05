import { date, fold } from './import.mjs';

export const fields = ['Nome 1', 'Nome 2', 'CPF 1', 'CPF 2', 'Matrícula', 'Partilha', 'Valor 1', 'Valor 2',
  'Data do casamento', 'Data da escritura', 'Regime', 'Cartório'];
export const defaults = {'certidão de casamento':90, 'matrícula':30};
export const types = {
  solicitação:['assunto','prazo'], resposta:['assunto'], compromisso:['assunto','prazo'], cumprimento:['assunto'],
  exigência:['documento'], envio:['documento','emissão','validade','arquivo'], revisão:['documento','arquivo'],
  partilha:['base'], orçamento:['base','valor'], guia:['id','taxa','valor','vencimento','arquivo'],
  comprovante:['id','valor','pagamento','arquivo'], baixa:['id'],
  minuta:['versão','arquivo', ...fields], auditoria:['versão','arquivo','resultado'], aprovação:['versão','arquivo'],
  proposta:['horário','modalidade','prazo','versão','arquivo'], confirmação:['horário','versão','arquivo'],
  referência:['arquivo', ...fields], escritura:['arquivo', ...fields]
};

const percentage = /^(\d+)(?:[.,](\d+))?\s*%?$/;

export function extract(text) {
  return text.split('\n').flatMap(line => {
    const separator = line.indexOf(':');
    if (separator < 0) return [];
    const type = Object.keys(types).find(key => fold(key) === fold(line.slice(0, separator)));
    if (!type) return [];
    const values = {};
    let previous;
    for (const value of line.slice(separator + 1).split(';')) {
      const at = value.indexOf('=');
      const key = at > 0 && types[type].find(key => fold(key) === fold(value.slice(0, at)));
      if (key) {
        values[key] = value.slice(at + 1).trim();
        previous = key;
      } else if (previous === 'Partilha') {
        values.Partilha += ';' + value.trim();
      }
    }
    return Object.values(values).some(Boolean) ? [{type,...values}] : [];
  });
}

function suggestions(message) {
  const text = message.text.split('\n')[0].trim();
  const required = text.match(/^Solicito (?:o envio (?:de|da|do) )?(.+?)\.$/i);
  const values = text.match(/^O valor (?:total )?da partilha (?:é|será de) (R\$\s*[\d.,]+)[.!]?$/i);
  const budget = text.match(/^Orçamento (?:de|é de) (R\$\s*[\d.,]+) (?:sobre|com base (?:em|de)) (R\$\s*[\d.,]+)[.!]?$/i);
  if (values) return [{type:'partilha',base:values[1].replace(/[.,]$/,'')}];
  if (budget) return [{type:'orçamento',valor:budget[1],base:budget[2].replace(/[.,]$/,'')}];
  if (required) return [{type:'solicitação',assunto:required[1]}];
  return [];
}

function amount(value) {
  const str = (value ?? '').replace(/^R\$\s*/, '').trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{2})?$/.test(str)) return null;
  const cents = Math.round(Number(str.replaceAll('.','').replace(',','.')) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export function validCpf(value) {
  const cpf = value.replace(/[.\-\s]/g, '');
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1+$/.test(cpf)) return false;
  return [9,10].every(i => (cpf.slice(0,i).split('').reduce((sum, n, j) => sum + n * (i + 1 - j), 0) * 10 % 11) % 10 === Number(cpf[i]));
}

function normalize(field, value) {
  if (field.startsWith('CPF') || field === 'Matrícula') return value.replace(/[.\-\s]/g,'');
  if (field.startsWith('Valor')) return amount(value);
  if (field.startsWith('Data')) return date(value);
  if (field === 'Partilha') {
    const parts = value.trim().replace(/[.!?]+$/,'').split(/[/;x×]|\be\b/i).map(part => part.trim());
    while (parts.at(-1) === '') parts.pop();
    const tokens = parts.map(part => part.match(percentage));
    if (!tokens.every(Boolean)) return null;
    const shares = tokens.map(([,whole,fraction = '']) => [whole.replace(/^0+(?=\d)/,''),fraction.replace(/0+$/,'')]);
    const scale = shares.reduce((max,[,fraction]) => Math.max(max,fraction.length),0);
    const total = shares.reduce((sum,[whole,fraction]) => sum + BigInt(whole + fraction.padEnd(scale,'0')),0n);
    return total === 100n * 10n ** BigInt(scale) ? shares.map(share => share.join('.')).join('/') : null;
  }
  return fold(value).replace(/\s+/g,' ');
}

const obj = (label,status,done,missing,issues = []) => ({label,status,done,missing,issues});
const status = (done,missing,issues = []) => issues.some(i => i.severity === 'material') ? 'bloqueado' :
  !missing.length ? 'concluído' : done.length ? 'em andamento' : 'pendente';
const item = (text,...evidence) => ({text,evidence:evidence.filter(Boolean)});
const material = (text,...evidence) => ({...item(text,...evidence),severity:'material'});
const day = 86400000;
const same = (a,b) => Boolean(a && b && fold(a) === fold(b));
const most = rows => rows.at(-1);
const after = (next, previous) => next.at > previous.at || (next.at === previous.at && next.message >= previous.message);

export function retainNotesForUnchangedRoles(messages, notes, previous, next) {
  const unchanged = new Set(Object.keys(previous).filter(role => previous[role] === next[role]).map(role => previous[role]));
  return Object.fromEntries(messages.filter(m => unchanged.has(m.author) && Object.hasOwn(notes,m.id))
    .map(m => [m.id,notes[m.id]]));
}

function dateTime(value) {
  const match = value?.match(/^(\d{1,2}\/\d{1,2}\/\d{2,4}) (\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const [,raw,h,m] = match;
  const stamp = date(raw);
  return stamp === null || Number(h) > 23 || Number(m) > 59 ? null : stamp + (Number(h)*60 + Number(m))*60000;
}

export function evaluate(messages, roles, files = [], options = {}) {
  const rules = {...defaults,...options.rules};
  const today = options.today ?? Date.now();
  const todayDay = Math.floor(today/day)*day;
  const a = 'advogado', c = 'cartório';
  const evidence = messages.flatMap(m => {
    const role = roles.advogado === m.author ? a : roles.cartório === m.author ? c : '';
    if (!role || !m.author) return [];
    const recorded = [...extract(m.text), ...(options.notes?.[m.id] ?? [])];
    const inferred = suggestions(m).filter(s => !recorded.some(r => r.type === s.type));
    return [...inferred, ...recorded]
      .map(row => ({...row,message:m.id,role,at:m.at}));
  }).sort((x,y) => x.at - y.at || x.message - y.message);
  const rows = (type,role) => evidence.filter(e => e.type === type && (!role || role === e.role));
  const file = name => {
    const matches = files.filter(f => f.name === name);
    return matches.length && matches.every(f => f.hash === matches[0].hash) ? matches[0] : null;
  };
  const verified = row => row && file(row.arquivo);
  const transcription = row => {
    const f = verified(row);
    return f?.text || (f ? file(f.name + '.txt')?.text : '') || '';
  };
  const key = row => verified(row) ? row.versão + ':' + file(row.arquivo).hash : null;
  const approvedSame = (row,expected) => key(expected) && key(row) === key(expected);
  const steps = [];
  function push(label, done, missing, issues) {
    steps.push(obj(label,status(done,missing,issues),done,missing,issues));
  }

  {
    const done = [], missing = [];
    if (roles.advogado && roles.cartório) done.push(item('Participantes identificados: ' + roles.advogado + ' (advocacia), ' + roles.cartório + ' (cartório).'));
    else missing.push(item('Confirme os dois participantes.'));
    for (const request of [...rows('solicitação'), ...rows('compromisso')]) {
      const isRequest = request.type === 'solicitação';
      const reply = rows(isRequest ? 'resposta' : 'cumprimento').find(e => after(e,request) &&
        (isRequest ? e.role !== request.role : e.role === request.role) && same(e.assunto,request.assunto));
      const deadline = date(request.prazo);
      const due = request.prazo ? ' · prazo ' + request.prazo : ' · sem prazo informado';
      if (reply) done.push(item(request.assunto + ' · ' + (isRequest ? 'respondido' : 'cumprido') + ' em ' + Math.round((reply.at-request.at)/60000) + ' min' + due, request,reply));
      else missing.push(item(request.assunto + (isRequest ? ': falta resposta' : ': falta cumprir compromisso') + due +
        (deadline !== null && deadline < todayDay ? ' (vencido)' : ''),request));
    }
    if (!rows('solicitação').length && !rows('compromisso').length) missing.push(item('Identifique solicitações e compromissos no diálogo.'));
    push('Governança do diálogo',done,missing);
  }
  {
    const done = [], missing = [];
    const requirements = new Map(rows('exigência',c).filter(r => r.documento).map(r => [fold(r.documento),r]));
    if (!requirements.size) missing.push(item('Identifique os documentos exigidos pelo cartório.'));
    for (const [name, required] of requirements) {
      const sent = most(rows('envio',a).filter(r => same(r.documento,name)));
      if (!sent) { missing.push(item(required.documento + ': falta envio.', required)); continue; }
      done.push(item(required.documento + ': envio informado.',required,sent));
      if (!verified(sent)) missing.push(item(required.documento + ': falta arquivo identificável.',sent));
      const review = rows('revisão',a).find(r => after(r,sent) && same(r.documento,name) && r.arquivo === sent.arquivo && verified(sent));
      if (!review) missing.push(item(required.documento + ': falta revisão da advocacia para este arquivo.',sent));
      else done.push(item(required.documento + ': revisão registrada.',sent,review));
      const limit = Object.entries(rules).find(([k]) => same(k,name))?.[1];
      const issue = date(sent.emissão), until = date(sent.validade);
      if (issue === null || issue > todayDay || (sent.validade && until === null) || (limit == null && !until))
        missing.push(item(required.documento + ': confirmar emissão e vigência aplicável.',sent));
      else if ((until !== null && until < todayDay) || (limit != null && todayDay - issue > limit*day))
        missing.push(item(required.documento + ': documento desatualizado.',sent));
      else done.push(item(required.documento + ': vigente em ' + new Date(todayDay).toLocaleDateString('pt-BR',{timeZone:'UTC'}) + '.',sent));
    }
    push('Documentos exigidos',done,missing);
  }
  {
    const done = [], missing = [], issues = [];
    const base = most(rows('partilha',a));
    const budget = most(rows('orçamento',c));
    if (!base || amount(base.base) === null) missing.push(item('Advocacia: informar valores da partilha.',base));
    else done.push(item('Base informada: R$ ' + base.base,base));
    if (!budget || amount(budget.base) === null || amount(budget.valor) === null) missing.push(item('Cartório: apresentar orçamento com valor e base.',budget));
    else if (base && amount(base.base) !== null) {
      if (budget.at < base.at || (budget.at === base.at && budget.message <= base.message)) missing.push(item('Solicitar orçamento após a informação da base vigente.',base,budget));
      else if (amount(base.base) !== amount(budget.base)) issues.push(material('Base divergente: R$ ' + base.base + ' × R$ ' + budget.base,base,budget));
      else done.push(item('Orçamento de R$ ' + budget.valor + ' sobre a base informada.',base,budget));
    }
    push('Orçamento do divórcio',done,missing,issues);
  }
  {
    const done = [], missing = [], issues = [];
    const guides = new Map(rows('guia',c).filter(r => r.id).map(r => [fold(r.id),r]));
    if (!guides.size) missing.push(item('Identifique as guias emitidas pelo cartório.'));
    for (const [id,g] of guides) {
      const end = date(g.vencimento), value = amount(g.valor);
      done.push(item(g.id + ' · ' + (g.taxa || 'taxa não identificada') + ' · R$ ' + (g.valor || '?') + ' · vence ' + (g.vencimento || '?'),g));
      if (!g.taxa || end === null || value === null || !verified(g)) missing.push(item(g.id + ': completar dados e arquivo da guia.',g));
      const proof = most(rows('comprovante',a).filter(r => same(r.id,id) && after(r,g)));
      const paid = date(proof?.pagamento);
      if (!proof || paid === null || paid > todayDay || !verified(proof)) missing.push(item(g.id + ': falta comprovante verificável com data de pagamento.',g,proof));
      else if (value === null || amount(proof.valor) !== value) issues.push(material(g.id + ': valor do comprovante não corresponde à guia.',g,proof));
      else {
        done.push(item(g.id + ': pago em ' + proof.pagamento + (end === null ? ' · prazo não verificável' : paid > end ? ' · após o vencimento' : ' · no prazo'),g,proof));
        if (end !== null && paid > end) missing.push(item(g.id + ': regularizar pagamento fora do prazo.',g,proof));
      }
      const settled = proof && most(rows('baixa',c).filter(r => same(r.id,id) && after(r,proof)));
      if (!settled) missing.push(item(g.id + ': falta baixa confirmada pelo cartório.',g,proof));
      else done.push(item(g.id + ': cartório confirmou a baixa.',settled));
    }
    push('Guias e taxas',done,missing,issues);
  }
  let final = null;
  {
    const done = [], missing = [], issues = [], versions = rows('minuta',c);
    const declarations = r => ({...extract(transcription(r)).find(e => e.type === 'referência'),...r});
    for (const [i,v] of versions.entries()) {
      const f = file(v.arquivo);
      done.push(item((v.versão || 'Versão não identificada') + ' · ' + (v.arquivo || 'sem arquivo') + (f ? ' · SHA-256 ' + f.hash : ''),v));
      const audited = most(rows('auditoria',a).filter(r => after(r,v) && approvedSame(r,v)));
      if (i < versions.length - 1 && audited?.resultado) done.push(item(v.versão + ': auditoria anterior — ' + audited.resultado + '.',v,audited));
      if (!i) continue;
      const before = versions[i-1], was = declarations(before), now = declarations(v);
      const comparable = (field,value) => normalize(field,value) ?? (field === 'Partilha' ? value : null);
      const changes = fields.filter(field => was[field] && now[field] && comparable(field,was[field]) !== comparable(field,now[field]));
      for (const field of changes) done.push(item(field + ': ' + was[field] + ' → ' + now[field],before,v));
    }
    const current = most(versions);
    const approvals = [a,c].map(role => most(rows('aprovação',role)));
    if (!key(current ?? {})) missing.push(item('Identifique a minuta vigente e anexe o arquivo para verificar o hash.',current));
    else {
      const audit = most(rows('auditoria',a).filter(r => after(r,current) && approvedSame(r,current)));
      if (!audit || !same(audit.resultado,'sem ressalvas')) {
        if (audit) issues.push(material('Auditoria com ressalva: ' + (audit.resultado || 'não especificada'),current,audit));
        else missing.push(item('Registrar auditoria da minuta vigente.',current));
      } else done.push(item('Minuta auditada sem ressalvas pela advocacia.',current,audit));
      if (approvals.every(Boolean) && (approvals[0].versão !== approvals[1].versão ||
        (key(approvals[0]) && key(approvals[1]) && key(approvals[0]) !== key(approvals[1]))))
        issues.push(material('Advocacia e cartório aprovaram versões diferentes.',...approvals));
      for (const [i,role] of [a,c].entries()) {
        if (!(approvals[i] && after(approvals[i],current) && approvedSame(approvals[i],current))) missing.push(item('Falta aprovação da versão vigente por ' + role + '.',current,approvals[i]));
        else done.push(item('Versão aprovada por ' + role + '.',approvals[i]));
      }
      if (!missing.length && !issues.length) final = current;
    }
    push('Minutas auditadas e versão final',done,missing,issues);
  }
  {
    const done = [], missing = [], issues = [];
    const proposal = most(rows('proposta',c));
    const when = dateTime(proposal?.horário);
    if (when === null || !proposal.modalidade) missing.push(item('Identifique data, horário e modalidade propostos (DD/MM/AAAA HH:MM).',proposal));
    else {
      done.push(item(proposal.horário + ' · ' + proposal.modalidade + ' · prazo de confirmação: ' + (proposal.prazo || 'não informado'),proposal));
      const confirms = [a,c].map(role => most(rows('confirmação',role).filter(r => after(r,proposal) && dateTime(r.horário) === when)));
      for (const [i,role] of [a,c].entries()) {
        if (!confirms[i]) missing.push(item('Falta confirmar o horário por ' + role + '.',proposal));
        else done.push(item('Horário confirmado por ' + role + '.',confirms[i]));
      }
      const cutoff = dateTime(proposal.prazo) ?? (date(proposal.prazo) !== null ? date(proposal.prazo) + day - 1 : null);
      if (proposal.prazo && cutoff === null) missing.push(item('Confirme o formato do prazo de confirmação.',proposal));
      else if ((!confirms.every(Boolean) && cutoff !== null && cutoff < todayDay) ||
        confirms.some(r => r && cutoff !== null && r.at > cutoff))
        missing.push(item('Prazo de confirmação vencido; atualizar a proposta.',proposal,...confirms));
      if (!final) missing.push(item('Vincular à minuta final aprovada pelas duas partes.',proposal));
      else if (!approvedSame(proposal,final) || confirms.filter(Boolean).some(r => !approvedSame(r,final)))
        issues.push(material('Arquivo do agendamento não corresponde à minuta final aprovada.',proposal,final,...confirms));
    }
    push('Agendamento da assinatura',done,missing,issues);
  }
  {
    const total = steps.length;
    const done = steps.filter(s => s.status === 'concluído');
    const missing = steps.filter(s => s.status !== 'concluído');
    push('Painel do advogado', [item(done.length + ' de ' + total + ' etapas concluídas antes da conferência da escritura.'),
      ...done.map(s => item(s.label + ': concluído.'))],missing.flatMap(s => [...s.missing,...s.issues].map(i => ({...i,text:s.label + ': ' + i.text}))));
  }
  {
    const done = [], missing = [], issues = [];
    const deed = rows('escritura',c).reduce((previous,current) =>
      previous?.message === current.message && (!previous.arquivo || !current.arquivo || previous.arquivo === current.arquivo)
        ? {...previous,...current,arquivo:current.arquivo || previous.arquivo}
        : current,null);
    const deedFile = verified(deed);
    if (!deedFile) missing.push(item('Identifique e anexe a escritura ou o traslado recebido.',deed));
    if (!final) missing.push(item('Aguarde uma minuta final auditada e aprovada pelas duas partes.'));
    if (deedFile) {
      const sameDeed = source => source.name === deedFile.name || source.hash === deedFile.hash;
      const comparableFinal = final && !sameDeed(verified(final));
      if (final && !comparableFinal) missing.push(item('A minuta final não pode ser o mesmo arquivo da escritura.',deed,final));
      const data = {...extract(transcription(deed)).find(e => e.type === 'escritura'),...deed};
      const finalData = comparableFinal ? {...extract(transcription(final)).find(e => e.type === 'referência'),...final} : null;
      const refs = rows('referência').filter(r => {
        if (!r.arquivo) return true;
        const source = verified(r);
        return source && !sameDeed(source);
      }).map(r => ({...extract(transcription(r)).find(e => e.type === 'referência'),...r}));
      for (const field of fields) {
        if (!data[field]) { missing.push(item(field + ': falta transcrição conferida na escritura.',deed)); continue; }
        if (field.startsWith('CPF') && !validCpf(data[field])) issues.push(material(field + ': dígitos verificadores inválidos.',deed));
        const expected = [...(finalData?.[field] ? [{...final,[field]:finalData[field]}] : []),...refs.filter(r => r[field])];
        if (comparableFinal && !finalData?.[field]) missing.push(item(field + ': falta transcrição na minuta aprovada.',final));
        if (!refs.some(r => r[field])) missing.push(item(field + ': falta fonte independente (documento ou mensagem).',deed));
        if (!expected.length) missing.push(item(field + ': falta fonte de comparação.',deed));
        if (!expected.length && field !== 'Partilha') continue;
        const actual = normalize(field,data[field]);
        if (actual === null) {
          issues.push(material(field === 'Partilha' ? 'Partilha: informe percentuais válidos que somem 100%.' :
            field + ': formato inválido na escritura.',deed));
          continue;
        }
        if (!expected.length) continue;
        const differences = new Map();
        for (const ref of expected) {
          const value = normalize(field,ref[field]);
          if (actual === value) continue;
          const key = value ?? ref[field];
          if (!differences.has(key)) differences.set(key,[]);
          differences.get(key).push(ref);
        }
        for (const sources of differences.values()) {
          const issue = material(field + ': escritura “' + data[field] + '” ≠ referência “' + sources[0][field] + '”.',deed,...sources);
          const citations = new Set(sources.map(r => 'mensagem #' + r.message + (r.arquivo ? ' / ' + r.arquivo : '')));
          issues.push({...issue,summary:issue.text + ' Fontes: ' + [...citations].join(' · ') + '.'});
        }
        if (!issues.some(i => i.text.startsWith(field + ':'))) done.push(item(field + ': sem divergência nas fontes registradas.',deed,...expected));
      }
      done.unshift(item('Conferência de ' + deed.arquivo + '; versão mais recente informada pelo cartório.',deed));
    }
    push('Escritura: inconsistências e erros materiais',done,missing,issues);
  }
  return {steps,final,summary:steps.map(s => s.label + ' — ' + s.status +
    [...s.issues,...s.missing].map(i => '\n• ' + (i.summary ?? i.text)).join('')).join('\n\n')};
}
