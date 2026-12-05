# Minuta Certa — roteiro do pitch (4 minutos)

| Tempo | Slide | Fala sugerida |
| --- | --- | --- |
| 0:00–0:20 | 01 · Abertura | Imagine conduzir um divórcio consensual organizado por mensagens. O acordo está claro, mas como saber qual arquivo realmente foi aprovado? O Minuta Certa transforma a conversa em uma trilha verificável até a averbação. |
| 0:20–0:42 | 02 · Problema | Há três riscos cotidianos: esquecer uma data, encaminhar a versão errada e confundir comprovante com baixa. Todos podem passar despercebidos se olharmos apenas a última mensagem do chat. |
| 0:42–1:05 | 03 · Solução | O painel responde: qual o estado, qual o prazo e qual a próxima ação? Cada constatação leva à origem. A regra é reproduzível; a decisão continua com a profissional. Este é o DEMO-001, inteiramente fictício. |
| 1:05–1:38 | 04 · Prazo | Abra a cena 4. Em cinco de dezembro, o painel mostra que faltam dois dias. Abra a mensagem das doze horas. Ela liga dois documentos à mesma data. Importar não é comprovar o envio; e o aceite do tabelionato chega separadamente. |
| 1:38–2:21 | 05 · Versões | Aprove a V2 no painel. Na V3, pause antes da mensagem seguinte: a cláusula quatro já revela 60/40 em vez de 50/50 e matrícula 12.354 em vez de 12.345. Abra os links. A V3 bloqueia mesmo com nome de final. A V4 volta correta, mas só muda de estado com novo clique de aprovação. |
| 2:21–2:55 | 06 · Pagamento | A guia MC-01 tem seu próprio vencimento. O comprovante chega, mas a recomendação muda para confirmar a baixa, não repetir o pagamento. Só depois de confirmado aparece a proposta de horário. Assinar não equivale a averbar. |
| 2:55–3:22 | 07 · Arquitetura | CloudFront entrega o painel por HTTPS a partir de um S3 privado. Para a IA opcional, CloudFront assina o acesso à Lambda, que valida o código do apresentador e chama Claude no Bedrock. Se a IA não estiver disponível, o painel sinaliza simulação e continua funcionando com as mesmas regras. |
| 3:22–3:42 | 08 · Governança | Nesta demo, nenhum número está conectado e não há dados de clientes. Produção exigiria autorização, acesso mínimo, retenção definida e revisão humana de saídas sensíveis, com bloqueios técnicos testados. |
| 3:42–4:00 | 09 · Convite | Não estamos prometendo que a IA decide um processo. Estamos demonstrando como reduzir retrabalho com evidência. O próximo passo é validar tempo de conferência e qualidade dos alertas em um piloto aprovado. |
