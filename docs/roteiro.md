# Minuta Certa: roteiro de 12 cenas

Caso DEMO-001, inteiramente fictício. Horário de São Paulo. Use junto ao handoff AWS na mesma tarefa do Devin. Sem WhatsApp real, envios, pagamentos ou assinatura.

## Conversa sintética para importação

Copie o bloco para whatsapp_demo.txt. Na demo, importe por etapas ou filtre pelo relógio de simulação para não mostrar eventos futuros.

```text
[04/12/2026 09:00] Advogada: Olá! Divórcio consensual com um imóvel. As partes ajustaram 50% para cada uma. Podem enviar orçamento e lista de documentos?
[04/12/2026 09:20] Tabelionato: Recebemos o pedido. Vou retornar com os documentos e a estimativa.
[04/12/2026 14:10] Tabelionato: Estimativa: R$ 1.200,00. Envie certidão atualizada, RG/CPF e comprovantes de endereço de ambos, matrícula do imóvel e proposta de partilha.
[05/12/2026 10:00] Advogada: Seguem certidão atualizada, RG/CPF de ambos, comprovante de endereço da Parte A e proposta de partilha.
[05/12/2026 10:20] Tabelionato: Recebi. Ainda faltam o comprovante de endereço da Parte B e a matrícula atualizada.
[05/12/2026 12:00] Tabelionato: Para seguirmos com a minuta, envie a matrícula e o comprovante da Parte B até 07/12/2026.
[07/12/2026 09:00] Advogada: Enviei a matrícula nº 12.345 e o comprovante da Parte B.
[07/12/2026 09:30] Tabelionato: Recebi e conferi os dois. O dossiê está completo. Envio a primeira minuta para conferência até 08/12.
[08/12/2026 11:00] Tabelionato: Segue a minuta V2 para conferência.
[08/12/2026 11:40] Advogada: Conferi a V2. A cláusula 4 traz 50% para cada parte e matrícula nº 12.345. Aprovo especificamente esse arquivo.
[09/12/2026 10:00] Tabelionato: Reencaminho o arquivo final.pdf para seguir com o caso.
[09/12/2026 10:25] Advogada: A V3 traz 60%/40% e nº 12.354. O correto é 50%/50% e nº 12.345. Podem corrigir e retornar até 10/12?
[10/12/2026 09:30] Tabelionato: Segue a V4 corrigida: 50% para cada parte e matrícula nº 12.345.
[10/12/2026 10:05] Advogada: Conferi e aprovei a V4 no painel. Podem confirmar o valor e enviar a guia oficial de emolumentos?
[10/12/2026 14:00] Tabelionato: Segue Guia MC-01, emolumentos de R$ 1.200,00, vencimento em 14/12/2026.
[10/12/2026 14:05] Advogada: Vou conferir o documento e orientar os clientes.
[11/12/2026 15:30] Advogada: Recebi o comprovante de R$ 1.200,00 e o encaminhei. Podem confirmar a baixa da guia MC-01?
[11/12/2026 15:45] Tabelionato: Anexo recebido. A confirmação ainda está em conferência.
[14/12/2026 09:00] Tabelionato: Pagamento de R$ 1.200,00 confirmado na guia MC-01. Podemos marcar 15/12 às 10h. Confirmem até 14/12 às 17h.
[14/12/2026 09:20] Advogada: Vou confirmar a disponibilidade das partes.
[14/12/2026 11:30] Advogada: As partes confirmaram a assinatura presencial em 15/12 às 10h. O arquivo para assinatura corresponde à V4 aprovada.
[15/12/2026 11:05] Tabelionato: Escritura assinada. Segue traslado para a averbação no Registro Civil.
```

## Roteiro e resultados esperados

### 01. O caso começa com um pedido claro

- **Estado:** AGUARDA TABELIONATO.
- **O painel aponta:** Pedido recebido. Orçamento e lista ainda não chegaram.
- **Prazo:** Sem data informada pelo tabelionato.
- **Próxima ação:** Registrar caso e contato oficial. Cobrar retorno só se a espera ultrapassar o prazo interno do escritório.
- **Fala de apoio:** Na abertura, o painel distingue uma tarefa do tabelionato de uma tarefa que já exige ação da advogada.

### 02. O orçamento vira checklist

- **Estado:** DOCUMENTOS PENDENTES.
- **O painel aponta:** Estimativa registrada. Nenhuma guia emitida. Cinco grupos de documentos a reunir.
- **Prazo:** Sem prazo para entrega nesta mensagem.
- **Próxima ação:** Pedir os documentos às partes. Se faltar a certidão atualizada, solicitar emissão ao Registro Civil competente.
- **Fala de apoio:** R$ 1.200,00 é estimativa fictícia, não tabela de emolumentos nem valor liberado para pagamento.

### 03. O envio é parcial

- **Estado:** FALTAM DOIS DOCUMENTOS.
- **O painel aponta:** Faltam endereço da Parte B e matrícula. Os demais itens foram recebidos, mas ainda não foram aceitos.
- **Prazo:** Nenhuma data confirmada até aqui.
- **Próxima ação:** Solicitar o comprovante à Parte B e obter a matrícula atualizada. Conferir cada anexo antes de enviar.
- **Fala de apoio:** O painel não fecha o checklist só porque encontrou uma frase dizendo 'seguem os documentos'.

### 04. O alerta aparece antes do vencimento

- **Estado:** VENCE EM 2 DIAS.
- **O painel aponta:** Duas entregas vinculadas à mesma mensagem. Importar os arquivos não comprova envio.
- **Prazo:** 07/12/2026. No relógio da demo (05/12), faltam 2 dias.
- **Próxima ação:** Providenciar, conferir e enviar os dois documentos. Registrar o envio e acompanhar o aceite.
- **Fala de apoio:** Abra a mensagem que sustenta o prazo. Sem data expressa, a regra mostra “sem prazo informado”. Se ambígua, “prazo a confirmar”.

### 05. O envio baixa o alerta de entrega

- **Estado:** DOSSIÊ ACEITO.
- **O painel aponta:** Entrega registrada em 07/12 e aceite confirmado separadamente.
- **Prazo:** Novo compromisso: minuta até 08/12, a cargo do tabelionato.
- **Próxima ação:** Acompanhar o retorno. Se a minuta não chegar até a data informada, pedir posição.
- **Fala de apoio:** Quando há comprovante de envio, o alerta de entrega fecha. Sem a segunda mensagem, o status seria ‘aguarda aceite’.

### 06. A V2 confere com os documentos

- **Estado:** V2 APROVADA INTERNAMENTE.
- **O painel aponta:** Cláusula 4, p. 2, coincide com o acordo do chat e a matrícula (p. 1). A aprovação pertence à V2.
- **Prazo:** Nenhuma data de assinatura definida.
- **Próxima ação:** Registrar a aprovação no painel, vinculada ao arquivo. Aguardar orientação sobre guias e agenda.
- **Fala de apoio:** Na aplicação, a advogada registra o aceite explicitamente no painel. A fala no chat é contexto, não um comando automático.

### 07. O arquivo “final.pdf” precisa voltar

- **Estado:** V3 BLOQUEADA.
- **O painel aponta:** Divergência na partilha e erro material na matrícula (cláusula 4, p. 2). O aceite da V2 não vale para a V3.
- **Prazo:** Retorno solicitado para 10/12. Ainda não confirmado.
- **Próxima ação:** Não encaminhar a V3. Enviar os dois apontamentos e acompanhar a resposta do tabelionato.
- **Fala de apoio:** Para o teste principal, pause após a primeira mensagem: mostre que o sistema encontra os dois erros antes de a advogada apontá-los. Abra as fontes.

### 08. A V4 corrigida exige novo aceite

- **Estado:** V4 REVISTA E APROVADA.
- **O painel aponta:** A V4 começou em ‘aguarda aprovação’. Só mudou de estado após novo aceite da advogada.
- **Prazo:** Sem prazo informado para emissão da guia.
- **Próxima ação:** Guardar o arquivo aprovado. Aguardar a guia e conferir valores e favorecido antes de orientar o pagamento.
- **Fala de apoio:** Se faltar tempo na apresentação ao vivo, mostre só a V4 corrigida em ‘aguarda aprovação’. A segunda fala continua válida como simulação do fluxo completo.

### 09. A guia traz um vencimento próprio

- **Estado:** GUIA EMITIDA.
- **O painel aponta:** Guia MC-01 vinculada. Valor igual à estimativa, sem comprovação de pagamento.
- **Prazo:** 14/12/2026. Alerta em 12/12 se continuar em aberto.
- **Próxima ação:** Conferir guia e favorecido por canal oficial. Solicitar pagamento às partes e pedir o comprovante.
- **Fala de apoio:** O exemplo tem somente emolumentos. Eventuais guias tributárias teriam registros e vencimentos próprios, sem cálculo automático.

### 10. Comprovante recebido não é baixa

- **Estado:** AGUARDA CONFIRMAÇÃO.
- **O painel aponta:** Comprovante recebido. Confirmação financeira em aberto.
- **Prazo:** Guia vence em 14/12. Não recomendar novo pagamento sem conferir a baixa.
- **Próxima ação:** Verificar se o comprovante corresponde à guia. Acompanhar resposta e cobrar confirmação se necessário.
- **Fala de apoio:** Mantenha visível o vencimento, mas troque a ação prioritária de ‘pagar’ para ‘confirmar baixa’, para evitar pagamento em duplicidade.

### 11. A baixa permite avançar para a agenda

- **Estado:** HORÁRIO PROPOSTO.
- **O painel aponta:** Pagamento confirmado pelo tabelionato. Horário oferecido, ainda sem aceite.
- **Prazo:** Responder até 14/12, 17h. Horário proposto: 15/12, 10h.
- **Próxima ação:** Confirmar disponibilidade e modalidade. Antes de responder, checar que o arquivo da assinatura é a V4.
- **Fala de apoio:** O pedido agora tem hora exata, diferente do vencimento da guia. O sistema fecha a pendência de baixa e abre a de confirmar horário.

### 12. Assinar e averbar são etapas distintas

- **Estado:** AVERBAÇÃO PENDENTE.
- **O painel aponta:** Horário confirmado e traslado recebido. Ainda não há prova da averbação.
- **Prazo:** Assinatura concluída. Sem prazo de averbação informado no exemplo.
- **Próxima ação:** Conferir o traslado, encaminhar ao Registro Civil e pedir certidão atualizada com a averbação.
- **Fala de apoio:** Encerrar o acompanhamento só quando a etapa final estiver comprovada. Se houver atos relativos aos bens, mantê-los em trilha própria.

## Complemento para Devin

- **Documentos:** acrescente matrícula fictícia nº 12.345 (p. 1) e PDF V4. V2 e V4 têm partilha 50%/50% e matrícula 12.345. V3, exibida como final.pdf, traz 60%/40% e 12.354. Mantenha hashes distintos, fontes rastreáveis e aprovação explícita por arquivo. Na rodada V3, importe primeiro só a mensagem de envio, sem a mensagem posterior da advogada que revela os erros.
- **Prazo:** com relógio simulado em 05/12, mostre “Vence em 2 dias” usando a mensagem de 05/12 às 12h. Avance a data com as cenas. Sem data, marque “sem prazo informado”; se ambígua, “prazo a confirmar”. Não feche a pendência após mero upload. Diferencie recebimento, conferência, envio e aceite. O aviso aparece no painel; não há agendamento de alerta externo.
- **Pagamento:** vincule guia e comprovante ao identificador MC-01. Após comprovante sem baixa, a ação é confirmar, não pagar outra vez. Separe o vencimento de 14/12 do prazo das 17h para confirmar horário.
- **Em quatro minutos:** priorize prazo, comparação V2/V3 e comprovação vs. baixa. Use V4 no fechamento se couber. Quando o ambiente aprovado estiver disponível, use o Bedrock real; identifique qualquer simulação. Grave o protótipo em funcionamento como backup.
- **Validação:** V2 deve corresponder ao acordo e à matrícula e só passar após aprovação específica. V3 deve bloquear por dois erros e falta de aprovação própria. Abra a mensagem e a página exatas em cada rodada. Registre o resultado observado somente depois do teste.
