export function parseChat(text) {
  return text.trim().split(/\r?\n/).map((line, index) => {
    const [, day, month, year, hour, minute, author, body] =
      line.match(/^\[(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)\] ([^:]+): (.+)$/) ?? [];
    if (!body) throw new Error('Mensagem inválida na linha ' + (index + 1));
    return { id: index + 1, day: year + '-' + month + '-' + day,
      time: hour + ':' + minute, author, body };
  });
}

export const scenes = [
  ['O caso começa com um pedido claro', 2, '2026-12-05'],
  ['O orçamento vira checklist', 3, '2026-12-05'],
  ['O envio é parcial', 5, '2026-12-05'],
  ['O alerta aparece antes do vencimento', 6, '2026-12-05'],
  ['O envio baixa o alerta de entrega', 8, '2026-12-07'],
  ['A V2 confere com os documentos', 10, '2026-12-08'],
  ['O arquivo “final.pdf” precisa voltar', 12, '2026-12-09'],
  ['A V4 corrigida exige novo aceite', 14, '2026-12-10'],
  ['A guia traz um vencimento próprio', 16, '2026-12-10'],
  ['Comprovante recebido não é baixa', 18, '2026-12-11'],
  ['A baixa permite avançar para a agenda', 20, '2026-12-14'],
  ['Assinar e averbar são etapas distintas', 22, '2026-12-15']
];
export const firstBatch = { 4: 7, 6: 11, 7: 13, 11: 21 };
export const dayPt = day => day.split('-').reverse().join('/');
export function deadline(day, input, { ambiguous = false } = {}) {
  if (ambiguous) return 'prazo a confirmar';
  if (!input) return 'sem prazo informado';
  const days = (Date.parse(input) - Date.parse(day)) / 86400000;
  if (!Number.isInteger(days)) return 'prazo a confirmar';
  if (days === 0) return 'Vence hoje';
  if (days < 0) return 'Prazo vencido';
  return 'Vence em ' + days + (days === 1 ? ' dia' : ' dias');
}

export function compare(doc, agreement, registry) {
  const pairs = [
    ['Partilha', agreement, doc.share, 'm1'],
    ['Matrícula', registry.number, doc.number, 'doc-matricula']
  ];
  return pairs.map(([field, expected, actual, source]) => ({field, expected, actual, source, differs: expected !== actual}));
}
export function fileApproval(state) {
  if (state.differences.some(item => item.differs)) return 'bloqueada';
  return state.approved ? 'aprovada' : 'aguarda aprovação';
}

export function evaluate(messages, sourceDocs, count, clock, approvals = new Set()) {
  const chat = messages.slice(0, count).filter(message => message.day <= clock);
  const message = id => chat.find(item => item.id === id);
  const share = message(1)?.body.match(/(\d+)% para cada/)?.[1];
  const agreement = share ? share + '%/' + share + '%' : '';
  const documents = sourceDocs.filter(doc => message(doc.message));
  const registry = documents.find(doc => doc.key === 'matricula');
  const minutes = documents.filter(doc => doc.key !== 'matricula').map(doc => {
    const entry = { ...doc, differences: compare(doc, agreement, registry),
      approved: approvals.has(doc.hash) };
    return { ...entry, status: fileApproval(entry) };
  });
  const current = minutes.at(-1);
  const due = message(6)?.body.match(/até (\d\d\/\d\d\/\d{4})/)?.[1];
  const delivery = due && !message(7) ? deadline(clock, due.split('/').reverse().join('-')) : null;
  const guideId = message(15)?.body.match(/MC-\d+/)?.[0];
  const receipt = !!guideId && !!message(17)?.body.includes(guideId);
  const cleared = !!guideId && !!message(19)?.body.includes(guideId);
  const result = (status, points, term, action, refs) => ({status, points, term, action, refs});
  let panel;

  if (message(22)) panel = result('Averbação pendente', 'Horário confirmado e traslado recebido. Ainda não há prova da averbação.',
    'Assinatura concluída · sem prazo informado para averbação.', 'Conferir o traslado, encaminhar ao Registro Civil e pedir certidão atualizada com a averbação.', ['m21','m22']);
  else if (message(21)) panel = result('Horário confirmado', 'As partes confirmaram a modalidade presencial e o arquivo corresponde à V4 aprovada.',
    'Assinatura em 15/12, às 10h.', 'Acompanhar a assinatura e solicitar o traslado.', ['m21','doc-v4']);
  else if (cleared) panel = result('Horário proposto', 'Pagamento confirmado pelo tabelionato. Horário oferecido, ainda sem aceite.',
    'Responder até 14/12, 17h. Horário proposto: 15/12, 10h.', 'Confirmar disponibilidade e modalidade. Antes de responder, checar que o arquivo da assinatura é a V4.', ['m19','m20','doc-v4']);
  else if (receipt) panel = result('Aguarda confirmação', 'Comprovante recebido. Confirmação financeira em aberto.',
    'Guia vence em 14/12. Não recomendar novo pagamento sem conferir a baixa.', 'Verificar se o comprovante corresponde à guia. Acompanhar resposta e cobrar confirmação se necessário.', ['m15','m17','m18'].filter(ref => ref !== 'm18' || message(18)));
  else if (guideId) panel = result('Guia emitida', 'Guia MC-01 vinculada. Valor igual à estimativa, sem comprovação de pagamento.',
    '14/12/2026. Alerta em 12/12 se continuar em aberto.', 'Conferir guia e favorecido por canal oficial. Solicitar pagamento às partes e pedir o comprovante.', ['m3','m15']);
  else if (current?.key === 'v4') panel = result(current.approved ? 'V4 revista e aprovada' : 'V4 aguarda aprovação',
    current.approved ? 'A V4 começou em “aguarda aprovação”. Só mudou de estado após novo aceite da advogada.' : 'Partilha e matrícula corrigidas. A V4 exige aprovação deste arquivo.',
    'Sem prazo informado para emissão da guia.', current.approved ? 'Guardar o arquivo aprovado. Aguardar a guia e conferir valores e favorecido antes de orientar o pagamento.' :
    'Conferir e aprovar a V4 no painel.', ['m13','doc-v4', ...(message(14) ? ['m14'] : [])]);
  else if (current?.key === 'v3') panel = result('V3 bloqueada', 'Divergência na partilha e erro material na matrícula (cláusula 4, p. 2). O aceite da V2 não vale para a V3.',
    message(12) ? 'Retorno solicitado para 10/12 · prazo a confirmar pelo tabelionato.' : 'Sem prazo informado para a correção.',
    'Não encaminhar a V3. Enviar os dois apontamentos e acompanhar a resposta do tabelionato.', ['m11','doc-v3','m1','doc-matricula', ...(message(12) ? ['m12'] : [])]);
  else if (current?.key === 'v2') panel = result(current.approved ? 'V2 aprovada internamente' : 'V2 aguarda aprovação',
    'Cláusula 4, p. 2, coincide com o acordo do chat e a matrícula (p. 1). A aprovação pertence à V2.', 'Nenhuma data de assinatura definida.',
    current.approved ? 'Aguardar orientação sobre guias e agenda.' : 'Registrar a aprovação no painel, vinculada ao arquivo.', ['m9','doc-v2','m1','doc-matricula', ...(message(10) ? ['m10'] : [])]);
  else if (message(8)) panel = result('Dossiê aceito', 'Entrega registrada em 07/12 e aceite confirmado separadamente.',
    'Novo compromisso: minuta até 08/12, a cargo do tabelionato.', 'Acompanhar o retorno. Se a minuta não chegar até a data informada, pedir posição.', ['m7','m8']);
  else if (message(7)) panel = result('Aguarda aceite', 'Envio registrado; a conferência do tabelionato ainda não chegou.',
    'Prazo de entrega encerrado pelo envio.', 'Acompanhar o aceite do tabelionato.', ['m6','m7']);
  else if (delivery) panel = result(delivery, 'Duas entregas vinculadas à mesma mensagem. Importar os arquivos não comprova envio.',
    due + ' · ' + delivery + '.', 'Providenciar, conferir e enviar os dois documentos. Registrar o envio e acompanhar o aceite.', ['m5','m6']);
  else if (message(5)) panel = result('Faltam dois documentos', 'Faltam endereço da Parte B e matrícula. Os demais itens foram recebidos, mas ainda não foram aceitos.',
    'Sem prazo informado até aqui.', 'Solicitar o comprovante à Parte B e obter a matrícula atualizada. Conferir cada anexo antes de enviar.', ['m4','m5']);
  else if (message(3)) panel = result('Documentos pendentes', 'Estimativa de R$ 1.200,00 registrada. Nenhuma guia emitida. Cinco grupos de documentos a reunir.',
    'Sem prazo informado para entrega nesta mensagem.', 'Pedir os documentos às partes. Se faltar a certidão atualizada, solicitar emissão ao Registro Civil competente.', ['m3']);
  else panel = result('Aguarda tabelionato', 'Pedido recebido. Orçamento e lista ainda não chegaram.',
    'Sem prazo informado pelo tabelionato.', 'Registrar caso e contato oficial. Cobrar retorno só se a espera ultrapassar o prazo interno do escritório.', ['m1','m2'].filter(ref => message(+ref.slice(1))));

  const checklist = message(3) ? ['Certidão atualizada', 'RG/CPF de ambas as partes', 'Comprovantes de endereço', 'Matrícula atualizada', 'Proposta de partilha'].map((name, index) => ({
    name, state: message(8) ? 'Aceito' : message(7) && [2,3].includes(index) ? 'Envio registrado' :
      message(4) && index === 2 ? 'Parte A recebida; falta Parte B' :
      message(4) && index !== 3 ? 'Recebido; aguarda aceite' : 'Pendente',
    source: message(8) ? 8 : message(7) && [2,3].includes(index) ? 7 : message(5) && [2,3].includes(index) ? 5 :
      message(4) && index !== 3 ? 4 : 3
  })) : [];
  return { ...panel, chat, documents, minutes, checklist, delivery,
    guide: guideId ? { id: guideId, receipt, cleared, due: '2026-12-14',
      alert: !cleared && clock >= '2026-12-12' ? deadline(clock, '2026-12-14') : null } : null };
}
