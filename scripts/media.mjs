import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const dir = '.media';
const output = 'site/docs';
const url = process.env.DEMO_URL ?? 'http://127.0.0.1:8765';
const chapters = [];
const narrationRate = 1.45;
const run = (cmd, args) => execFileSync(cmd, args, {encoding:'utf8', stdio:['ignore','pipe','inherit']}).trim();
const chrome = process.env.CHROME_BIN ?? run('which', ['google-chrome']);
const ffmpeg = (...args) => run('ffmpeg', ['-nostdin','-loglevel','error','-y', ...args]);

async function exportPitch(page) {
  await page.goto('about:blank');
  await page.setContent(await readFile('site/pitch.html', 'utf8'));
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#counter').innerText(), '2 / 9');

  const publicUrl = process.env.PUBLIC_URL;
  const placeholder = 'https://pitch.invalid/';
  const base = new URL(publicUrl || placeholder);
  assert(/^https?:$/.test(base.protocol) && !base.search && !base.hash && !base.username && !base.password,
    'PUBLIC_URL deve ser uma URL HTTP(S) de publicação, sem consulta, fragmento ou credenciais.');
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const linkCount = await page.locator('main a[href]').evaluateAll((links, root) => {
    for (const link of links) link.href = new URL(link.getAttribute('href'), root).href;
    return links.length;
  }, base.href);
  let pdf = await page.pdf({preferCSSPageSize:true, printBackground:true});
  if (!publicUrl) {
    let rewritten = 0;
    const bytes = pdf.toString('latin1').replace(/^\/URI \(https:\/\/pitch\.invalid\/([^\r\n)]*)\)/gm, (entry, path) => {
      const relative = posix.relative('docs', path || 'index.html');
      rewritten++;
      // Preserve the byte offsets in Chromium's PDF cross-reference table.
      return ('/URI (' + relative + ')').padEnd(entry.length);
    });
    assert.equal(rewritten, linkCount, 'Nem todos os links relativos foram exportados.');
    pdf = Buffer.from(bytes, 'latin1');
  }
  await writeFile(output + '/minuta-certa-pitch.pdf', pdf);
}

if (process.argv.includes('--pitch-only')) {
  const browser = await chromium.launch({executablePath:chrome});
  try {
    await exportPitch(await browser.newPage({viewport:{width:1440,height:1000}}));
    console.log('Pitch PDF: ' + output + '/minuta-certa-pitch.pdf');
  } finally {
    await browser.close();
  }
  process.exit(0);
}

await mkdir(dir, {recursive:true});
const server = process.env.DEMO_URL ? null : spawn('python3', ['-m','http.server','8765','--bind','127.0.0.1','--directory','site'], {stdio:'ignore'});
let browser;
try {
  for (let attempt = 0; attempt < 30; attempt++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({executablePath:chrome});
  const page = await browser.newPage({viewport:{width:1440,height:1000}, deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const screenshot = async (name, narration, focus, margin = 28) => {
    await page.locator(focus).evaluate((el, offset) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset), margin);
    const still = dir + '/' + name + '.png';
    await page.screenshot({path:still});
    chapters.push({still,narration});
  };
  const openRegistered = id => page.locator(id + ' details').last().locator('summary').click();
  await page.goto(url);
  await screenshot('01-importacao','O Minuta Certa é um painel de governança do diálogo entre advocacia e cartório no WhatsApp. Importe um arquivo de texto ou um ZIP da conversa, com anexos quando disponíveis. Os arquivos reais ficam no navegador. Aqui vamos abrir um caso fictício de divórcio consensual.', '.hero');
  await page.locator('#sample').click();
  await page.locator('#progress').getByText('7 de 8 verificações concluídas').waitFor();
  await openRegistered('#step-1');
  await screenshot('02-dialogo','O primeiro passo identifica os participantes. Em uma conversa real, você confirma quem é da advocacia e quem representa o cartório. O painel mostra solicitações, compromissos, tempo de resposta e prazo. O vínculo leva à mensagem exata. Quando a regra não reconhece um fato, a pessoa responsável registra a evidência manualmente.', '#step-1');
  await page.locator('#step-1 a[href="#m1"]').click();
  assert(await page.locator('#m1').isVisible());
  await openRegistered('#step-2');
  await openRegistered('#step-3');
  await screenshot('03-documentos-orcamento','No checklist, o cartório exigiu identidade, certidão de casamento e matrícula. Para cada item, enviar, revisar e confirmar a atualização são verificações diferentes. Os limites de idade são configuráveis, não são prazos legais. O orçamento de mil e duzentos reais só fecha depois que o cartório usa a base de duzentos mil reais informada pela advogada.', '#step-2');
  await openRegistered('#step-4');
  await screenshot('04-guias','Há duas guias: uma de emolumentos e outra de imposto fictício. Para cada uma o painel separa o vencimento, o recibo, a data e o valor de pagamento. Também aparece a evidência de baixa confirmada pelo cartório. Um recibo sozinho não deve ser confundido com essa confirmação, nem com uma ordem para pagar novamente.', '#step-4');
  await page.locator('#step-4 details summary').click();
  await openRegistered('#step-5');
  await screenshot('05-minutas','A primeira minuta trazia matrícula e proporção divergentes. A segunda corrigiu os pontos. Revisão e aprovação são vinculadas ao arquivo e ao seu identificador digital. É necessário o aceite explícito tanto da advocacia quanto do cartório, na mesma versão. O painel não confia apenas no nome do PDF.', '#step-5');
  await openRegistered('#step-6');
  await screenshot('06-agendamento','A seguir aparece o horário presencial de assinatura, o prazo para responder e os dois aceites. O arquivo do agendamento precisa corresponder à versão final auditada. Se o cartório e a advogada aprovarem arquivos diferentes, o painel aponta o bloqueio em vez de presumir que estão falando da mesma minuta.', '#step-6');
  await openRegistered('#step-7');
  await screenshot('07-painel','No painel do advogado, cada etapa mostra o que já aconteceu e o que ainda falta. O resumo pode ser copiado para revisão humana. O produto não envia mensagens pelo WhatsApp, não faz pagamentos e não assina documentos. A conferência da escritura continua separada da confirmação do horário.', '#step-7');
  assert.match(await page.locator('#step-8 .issues').innerText(),/12\.354.*12\.345/);
  await screenshot('08-escritura-bloqueada','Veja por que a conferência final importa. A escritura recebida traz matrícula doze mil trezentos e cinquenta e quatro, mas a minuta aprovada e o documento do registro trazem doze mil trezentos e quarenta e cinco. O painel marca erro material, apresenta as fontes e não libera a escritura. Também compara nomes, CPFs, partilha, valores, datas, regime de bens e cartório.', '#step-8');
  const link = page.locator('#step-8 .issues a').filter({hasText:'escritura-recebida.pdf'}).first();
  assert.equal(await link.getAttribute('rel'),'noopener');
  const [pdfTab] = await Promise.all([page.waitForEvent('popup'),link.click()]);
  assert.match(pdfTab.url(),/^blob:/);
  await pdfTab.close();
  await page.locator('#sample-stage').selectOption('17');
  await page.locator('#progress').getByText('8 de 8 verificações concluídas').waitFor();
  await openRegistered('#step-8');
  await screenshot('09-escritura-corrigida','Quando chega o arquivo corrigido, a verificação é refeita contra as fontes. A inconsistência deixa de bloquear o caso, e a primeira escritura permanece no histórico de mensagens. É um auxílio de revisão, não um parecer jurídico. A combinação de evidência e validação humana protege contra erros que uma lista de tarefas não enxerga.', '#step-8');
  await screenshot('10-governanca','A arquitetura usa regras locais e entrega o painel por HTTPS a partir de armazenamento privado na AWS. A extração opcional por inteligência artificial só usa o exemplo fictício. Para conectar um número e automatizar recebimentos, é preciso primeiro aprovar permissões, retenção, isolamento e o canal oficial. Assim, a governança começa antes de qualquer automação.', '#privacidade', 200);
  await page.locator('#clear').click();
  assert(await page.locator('#workspace').isHidden());
  await page.locator('#import').setInputFiles({name:'_chat.txt',mimeType:'text/plain',buffer:Buffer.from('[01/12/26, 10:00:00] Ana: Solicito retorno.\n[01/12/26, 10:30:00] Cartório: Recebido.')});
  await page.locator('#lawyer').selectOption('Ana');
  await page.locator('#registry').selectOption('Cartório');
  await page.locator('#confirm').click();
  assert(await page.locator('#sample-tools').isHidden());
  await page.locator('#register summary').click();
  await page.locator('#message-id').fill('2');
  await page.locator('#kind').selectOption('resposta');
  await page.locator('input[data-key="assunto"]').fill('retorno');
  await page.locator('#save').click();
  assert.equal(await page.locator('#step-1 .pill').innerText(),'concluído');
  if (!process.argv.includes('--video-only')) await exportPitch(page);
  assert.deepEqual(errors, []);
  console.log('Navegador: oito verificações, fontes, PDF em nova aba, bloqueio e correção da escritura, importação iOS e registro manual verificados.');
} finally {
  await browser?.close();
  server?.kill();
}

const timestamp = seconds => {
  const ms = Math.round(seconds * 1000);
  const pad = (number, count = 2) => String(number).padStart(count, '0');
  return pad(Math.floor(ms / 3600000)) + ':' + pad(Math.floor(ms / 60000) % 60) + ':' +
    pad(Math.floor(ms / 1000) % 60) + ',' + pad(ms % 1000, 3);
};
const chunks = text => {
  const sections = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line.length + word.length >= 92) { sections.push(line); line = ''; }
    line += (line ? ' ' : '') + word;
  }
  if (line) sections.push(line);
  return sections;
};
let elapsed = 0;
let subtitleId = 1;
const subtitles = [];
const clips = [];
for (const [i, chapter] of chapters.entries()) {
  const files = [];
  let duration = 0;
  for (const [j, part] of chunks(chapter.narration).entries()) {
    const target = dir + '/voice-' + i + '-' + j + '.mp3';
    run('curl', ['--retry','2','--max-time','20','-fsSL','--get','https://translate.google.com/translate_tts',
      '--data-urlencode','ie=UTF-8','--data-urlencode','client=tw-ob','--data-urlencode','tl=pt-br','--data-urlencode','q=' + part,'-o',target]);
    const length = Number(run('ffprobe', ['-v','error','-show_entries','format=duration','-of','csv=p=0',target]));
    subtitles.push(subtitleId++ + '\n' + timestamp(elapsed + duration / narrationRate) + ' --> ' + timestamp(elapsed + (duration + length) / narrationRate) +
      '\n' + part + '\n');
    duration += length;
    files.push("file '" + target.split('/').at(-1) + "'");
  }
  const list = dir + '/voice-' + i + '.txt';
  await writeFile(list, files.join('\n') + '\n');
  const clip = dir + '/clip-' + i + '.mp4';
  const chapterDuration = duration / narrationRate + 1.1;
  ffmpeg('-r','15','-loop','1','-i',chapter.still,'-f','concat','-safe','0','-i',list,
    '-t',chapterDuration.toFixed(3),'-af','atempo=' + narrationRate + ',apad','-vf','scale=1280:-2','-c:v','libx264','-preset','ultrafast',
    '-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','96k',clip);
  clips.push("file '" + clip.split('/').at(-1) + "'");
  elapsed += Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0',clip]));
  console.log(chapter.still + ': ' + Math.round(chapterDuration) + ' s');
}
await writeFile(dir + '/clips.txt', clips.join('\n') + '\n');
const captions = output + '/minuta-certa-demo.srt';
await writeFile(captions, subtitles.join('\n'));
ffmpeg('-f','concat','-safe','0','-i',dir + '/clips.txt','-i',captions,'-c:v','copy','-c:a','copy',
  '-c:s','mov_text','-metadata:s:s:0','language=por','-movflags','+faststart',output + '/minuta-certa-demo.mp4');
console.log('Vídeo: ' + timestamp(elapsed) + ' · ' + output + '/minuta-certa-demo.mp4');
