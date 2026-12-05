# Minuta Certa

Painel em pt-BR para governar o diálogo entre advocacia e cartório na jornada do divórcio consensual, da exportação do WhatsApp à conferência da escritura. Nenhuma conta de WhatsApp é conectada ou operada pelo painel.

## Rodar e apresentar

```sh
npm ci                     # Node 22+ para ferramentas, não para servir a aplicação
npm test                   # importação, regras, evidências, segurança e configuração AWS
python3 -m http.server 8765 --directory site
```

Abra [o painel](http://localhost:8765/) ou [o pitch](http://localhost:8765/pitch.html). Use **Abrir exemplo DEMO-001** e troque o recorte entre a escritura com matrícula incorreta e a escritura corrigida. Para outro caso, exporte a conversa no WhatsApp e importe o TXT (Android/iOS, dia/mês/ano) ou ZIP simples (um TXT da conversa e anexos, sem senha, até 20 MB e 100 entradas). Adicione os anexos separadamente se necessário e confirme quem representa cada lado.

O painel abre a mensagem original na trilha e PDFs vinculados em outra aba. Há regras determinísticas conservadoras: texto livre não reconhecido nunca vira aprovação ou baixa automaticamente. Use **Registrar evidência na mensagem** para capturar dados confirmados pelo revisor; as linhas estruturadas do exemplo também funcionam no formato `Tipo: campo=valor; campo=valor`. Para comparar PDFs, registre os campos a partir do original na mensagem correspondente (tipo **minuta**, **referência** ou **escritura**) ou anexe uma transcrição conferida `nome.pdf.txt`; o painel não faz OCR, extração automática de PDF, verificação de autenticidade ou assinatura. O SHA-256 identifica os bytes anexados, não torna a origem autêntica. Nomes duplicados com hashes diferentes não são vinculados. Os registros manuais são vinculados à mensagem selecionada, não alteram seu texto e não constituem uma trilha imutável.

As oito verificações cobrem diálogo e prazos, exigência/envio/revisão/atualização de documentos, orçamento versus base da partilha, guias e baixas, versões e dupla aprovação, agendamento, resumo do advogado e erros materiais da escritura. A conferência inclui nomes, dígitos verificadores de CPF, matrícula, partilha/valores, datas, regime e cartório. Os padrões de 90 dias para a certidão de casamento e 30 para a matrícula são configuráveis e não são prazos legais. O resumo é copiável, não enviado. **Limpar caso** ou recarregar a aba descarta o caso e os registros locais; não há armazenamento de casos no servidor.

- [Roteiro da demo](docs/roteiro.md) e [roteiro falado do pitch (4 min)](docs/pitch-roteiro.md).
- [Pitch em HTML](site/pitch.html), [PDF](site/docs/minuta-certa-pitch.pdf), [vídeo narrado](site/docs/minuta-certa-demo.mp4) e [legendas](site/docs/minuta-certa-demo.srt).
- `npm run docs` recria PDFs fictícios e o manifesto com SHA-256. `npm run media` recria o material de apresentação a partir da aplicação via Playwright, Chrome, Python, curl, FFmpeg/ffprobe e síntese de voz em pt-BR (com rede; transmite apenas a narração fictícia). Defina `CHROME_BIN` se o executável do Chrome não estiver no PATH. Use `DEMO_URL=http://127.0.0.1:8765` para apontar a uma instância existente em vez de iniciar outra.
- `npm run media -- --pitch-only` exporta só o PDF, sem refazer o vídeo. Os links do PDF são relativos à pasta `docs/` do site por padrão; para distribuí-lo separadamente, exporte com `PUBLIC_URL=https://seu-dominio.example npm run media -- --pitch-only`.
- `npm run media -- --video-only` verifica o fluxo no navegador e atualiza o vídeo e as legendas sem exportar o pitch.

## Arquitetura AWS (us-east-1)

```mermaid
flowchart LR
  Browser[Navegador: conversa, anexos, regras e evidências locais] -->|HTTPS| CF[CloudFront + AWS WAF]
  CF -->|OAC SigV4| S3[S3 privado: HTML, chat sintético, PDFs e vídeo]
  CF -->|Logs de acesso sem IP ou consulta| CW[CloudWatch Logs]
  CF -. /api/* com OAC SigV4 .-> L[Lambda Function URL: AWS_IAM]
  L -. valida o código do apresentador .-> S[SSM SecureString]
  L -.-> B[Amazon Bedrock: Claude]
```

O site não precisa da IA. A extração opcional usa apenas falas em texto livre do exemplo fictício, fornecidas pela Lambda; o navegador envia somente o limite do recorte e nunca envia conversas importadas. O resultado é consultivo e não altera o painel. A IA é desligada por padrão. Quando habilitada, somente apresentadores com código podem invocar o Bedrock; o navegador guarda o código apenas na memória da página. O CloudFront assina a chamada à Function URL com OAC (SigV4), e a política de recurso limita o acesso do serviço CloudFront a esta distribuição. Chamadas diretas sem assinatura são rejeitadas pelo IAM antes de invocar a Lambda. O navegador envia `x-amz-content-sha256` com o SHA-256 do corpo exato do POST. A rota usa a mesma origem do site, sem CORS nem cache de respostas.

O AWS WAF vem ligado, com regras gerenciadas Common e Known Bad Inputs, sem amostragem de requisições e com limites por IP de 60 chamadas à API e 600 ao site por janela de cinco minutos. A Lambda tem concorrência reservada de 2, sem concorrência provisionada, e o Bedrock não tem throughput provisionado. O WAF tem cobrança fixa (aprox. US$ 9/mês para esta ACL com quatro regras, antes de requisições). Limites e avisos não são teto de gastos. Habilite a IA somente na janela da demo, com conta/modelo autorizados.

Quando habilitada, a Lambda chama o endpoint Bedrock Runtime de `us-east-1` com o perfil geográfico dos EUA do [Claude Haiku 4.5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-4-5.html). Ele pode rotear o processamento para Virgínia, Ohio ou Oregon; não garante residência em uma única região. A política autoriza somente esse perfil e esse modelo nos três destinos, condicionado ao perfil.

## Validar, publicar e desmontar

```sh
npm run synth -- -q
npm run synth -- -c enableAi=true -q
npm run synth -- -c enableAi=true -c enableWaf=false -q
./scripts/deploy.sh --bootstrap # primeira vez, se a conta permitir bootstrap CDK
# IA opcional; configure o e-mail de orçamento quando autorizado:
ENABLE_AI=true BUDGET_ALERT_EMAIL=responsavel@example.com ./scripts/deploy.sh
```

Credenciais STS devem ser provisionadas no ambiente por canal seguro: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` e `AWS_DEFAULT_REGION=us-east-1`. Nunca coloque segredos no código. O script valida a sessão, implanta a stack, sincroniza o site privado e imprime a URL HTTPS depois da invalidação. Verifique nela a importação, as oito verificações e a troca de escritura bloqueada para corrigida. No fim da demo, esvazie **somente** o bucket identificado em `cdk.out/outputs.json` e remova a stack com `npx --no-install cdk destroy` (use o contexto implantado). Logs têm retenção de sete dias.

- Na primeira implantação com IA, o script cria o parâmetro SSM `/minuta-certa/demo/presenter-code` como `SecureString` (tier Standard, chave gerenciada `aws/ssm` por padrão) se não existir e mostra o código uma vez em um terminal privado. Em execução não interativa, provisione o parâmetro previamente, usando um código aleatório forte. A sessão de implantação precisa de permissão de leitura/criação para esse parâmetro. Compartilhe o código apenas por canal seguro com os apresentadores.
- Para usar uma chave KMS gerenciada pelo cliente, defina `PRESENTER_CODE_KMS_KEY_ARN` com o ARN da chave em `us-east-1` (não um alias). O script passa o ARN ao SSM na criação e ao CDK como `-c presenterCodeKmsKeyArn=...`. Se o parâmetro já existir, informe o ARN da chave que o protege: o script não o sobrescreve nem altera sua criptografia. O CDK concede à função `kms:Decrypt` somente nessa chave, via SSM e para esse parâmetro. A política da chave deve permitir a autorização da função por IAM; para criar o parâmetro Standard com essa chave, a sessão de implantação também precisa de `kms:Encrypt`.
- Para alterar o código, substitua o valor do parâmetro por canal seguro; as funções em execução podem usar o valor anterior por até um minuto. Ao desmontar a demo, remova também o parâmetro SSM criado fora da stack se não for mais necessário.
- `BUDGET_ALERT_EMAIL` (ou contexto CDK `budgetEmail`) configura um orçamento mensal **da conta** de US$ 20 com alerta ao ultrapassar 80% do gasto real; sem endereço, não é criado. `ENABLE_WAF=false` (ou contexto `enableWaf=false`) desliga o WAF, mas mantém a autenticação IAM da Function URL e a validação do código do apresentador; use apenas em ambiente de teste aprovado.
- Após publicar com IA, confirme que a Function URL direta rejeita chamadas não assinadas com HTTP 403, que a rota CloudFront rejeita chamadas sem código (com SHA-256 válido) com HTTP 401 e que o código aprovado retorna um resumo. Mantenha o código fora de logs, histórico de comandos e gravações.

## Governança para uma futura integração

Este projeto não instala OpenBot e não conecta número. O responsável deve registrar quatro decisões: o que o agente pode acessar, quem pode acioná-lo, o que pode enviar e a quem, e quais dados pode consultar. Host, número, provedor/conta, responsáveis, classificação e retenção precisam de autorização explícita; campo vazio significa não autorizado.

Em produção, avalie um canal oficial antes de aceitar os riscos de um cliente não oficial. Separe host, conta e ambiente; limite sistema, rede, leitura e saída tecnicamente, sem confiar apenas no prompt ou em modo de workspace. Desligue scripts, uso do computador e conectores não aprovados. Exija aprovação humana para envios externos e dados sensíveis. Teste acessos autorizados e negados, delegação, reconexão e contenção antes de ligar um número. Se um controle obrigatório não puder ser testado, não libere o canal.

**Desenho desativado (não implementado):** WhatsApp Business Cloud API → webhook dedicado HTTPS → Lambda de recebimento → fila e armazenamento privado segregado por escritório/caso. Validar desafio da Meta e assinatura `X-Hub-Signature-256` sobre os bytes brutos, aceitar apenas contas e números aprovados, deduplicar por ID de evento, isolar permissões de leitura e mascarar logs. O piloto depende de autorização dos responsáveis, base legal e transparência LGPD, minimização, prazo de retenção/exclusão, trilha de acesso e procedimento de incidente. Credenciais só por canal seguro. Sem endpoint de envio, sem permissões de envio para o painel e sem ativação automática; uma eventual etapa de envio requer aprovação separada.