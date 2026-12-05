import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const dir = '.media';
const output = 'site/docs';
const url = process.env.DEMO_URL ?? 'http://127.0.0.1:8765';
const chapters = [];
const narrationRate = 1.12;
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
  const next = () => page.locator('#next').click();
  const status = async text => {
    await page.locator('.status').waitFor();
    assert.equal(await page.locator('.status').innerText(), text.toUpperCase());
  };
  const shot = async (name, narration, focus = '#scene', margin = 100, view = page) => {
    await view.locator(focus).evaluate((el, offset) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - offset), margin);
    const still = dir + '/' + name + '.png';
    await view.screenshot({path:still});
    chapters.push({still, narration});
  };
  const openEvidence = async link => {
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.equal(await link.getAttribute('rel'), 'noopener');
    const origin = page.url();
    const [tab] = await Promise.all([page.waitForEvent('popup'), link.click()]);
    assert.equal(page.url(), origin);
    return tab;
  };
  await page.goto(url);
  await status('Aguarda tabelionato');
  await shot('01-abertura', 'Imagine acompanhar um divórcio consensual por mensagens. Qual prazo exige ação? Qual versão foi aprovada? O Minuta Certa organiza essas evidências, sem substituir a decisão da advogada. O caso exibido é inteiramente fictício.', '.hero', 90);
  await next(); await next(); await next();
  await status('Vence em 2 dias');
  await shot('02-prazo', 'No relógio da demonstração é cinco de dezembro. O alerta mostra que faltam dois dias. Sem uma data expressa, o painel não inventa prazo.', '#scene', 30);
  const messageTab = await openEvidence(page.locator('#scene a[href="?mensagem=6"]'));
  assert.match(await messageTab.locator('#m6').innerText(), /até 07\/12\/2026/);
  await shot('02b-mensagem', 'A fonte abre em outra aba. A mensagem confirma que a matrícula e o comprovante de endereço vencem em sete de dezembro.', 'main', 90, messageTab);
  await messageTab.close();
  await status('Vence em 2 dias');
  await next();
  await status('Aguarda aceite');
  await shot('03-envio', 'Entrou a prova de envio. O alerta de entrega fecha, mas o painel ainda aguarda aceite. Importar um arquivo, registrar o envio e obter a conferência do tabelionato não são a mesma coisa.');
  await next(); await next();
  await status('V2 aguarda aprovação');
  await page.locator('#approve').click();
  await status('V2 aprovada internamente');
  assert.match(await page.locator('#doc-v2 a').first().getAttribute('href'), /minuta-v2.pdf#page=2$/);
  await shot('04-v2', 'A cláusula quatro, na página dois da versão dois, confere com o acordo e com a matrícula da página um. O registro de aprovação foi feito no painel e pertence só a este arquivo. O identificador permite verificar exatamente qual versão foi conferida.', '#comparison', 115);
  await next();
  await page.reload();
  await status('V3 bloqueada');
  assert.equal(await page.locator('#m12').count(), 0);
  assert.match(await page.locator('#doc-v2').innerText(), /Minuta V2 · aprovada/);
  assert.equal(await page.locator('#comparison td.error').count(), 2);
  assert.match(await page.locator('#comparison td.error').first().innerText(), /60%\/40%/);
  await shot('05-v3', 'Pausa. Só chegou a mensagem de envio. Antes de a advogada apontar o erro, a comparação já mostra sessenta por quarenta no lugar de cinquenta por cinquenta. A matrícula também mudou. Final ponto PDF é só o nome do arquivo. A aprovação anterior não vale para essa versão.', '#comparison', 470);
  const pdfTab = await openEvidence(page.locator('#comparison td.error a').first());
  await pdfTab.waitForURL(url => url.pathname.endsWith('/final.pdf') && url.hash === '#page=2');
  await pdfTab.close();
  await status('V3 bloqueada');
  await next();
  await page.goto(url + '/pitch.html');
  await page.goBack();
  await status('V3 bloqueada');
  assert.match(await page.locator('#m12').innerText(), /A V3 traz/);
  assert.match(await page.locator('#doc-v2').innerText(), /Minuta V2 · aprovada/);
  await next();
  await status('V4 aguarda aprovação');
  await page.locator('#approve').click();
  await status('V4 revista e aprovada');
  await shot('06-v4', 'Na versão quatro, os dois campos voltam ao acordado. Mesmo assim, a versão corrigida só muda de estado após novo aceite explícito. Feita a revisão, o próximo passo é aguardar e conferir a guia oficial.', '#comparison', 470);
  await next(); await next();
  await status('Guia emitida');
  await shot('07-guia', 'A guia eme cê zero um tem vencimento próprio. O valor de mil e duzentos reais é fictício. A estimativa inicial não era uma guia. Nesta demonstração não é feito nenhum pagamento.', '#finance', 240);
  await next();
  await status('Aguarda confirmação');
  assert.match(await page.locator('#finance').innerText(), /Baixa: não confirmada/);
  await shot('08-comprovante', 'O comprovante foi recebido, mas não é baixa. O vencimento continua visível. Agora a próxima ação é conferir se o comprovante corresponde à guia e cobrar a confirmação, em vez de recomendar outro pagamento.', '#scene', 30);
  await next();
  await status('Horário proposto');
  assert.match(await page.locator('#scene').innerText(), /14\/12, 17h/);
  await shot('09-baixa', 'Com a baixa confirmada pelo tabelionato, aparece a oferta de horário. Responder até as dezessete horas é um novo prazo, independente do vencimento da guia. A assinatura ainda precisa ser confirmada.', '#scene');
  await next(); await next();
  await status('Averbação pendente');
  await shot('10-averbacao', 'O horário foi aceito. O tabelionato informa que a escritura foi assinada e remete o traslado. Ainda falta comprovar a averbação. No Minuta Certa, assinar e averbar são etapas distintas, e cada estado tem uma fonte que pode ser aberta.');
  await page.locator('#ai').click();
  if (!process.env.DEMO_URL) {
    await page.waitForFunction(() => document.querySelector('#ai-result').textContent.startsWith('Simulação'));
  }
  await shot('11-governanca', 'A demonstração usa apenas uma conversa sintética, sem número conectado. Na AWS, o painel é entregue por CloudFront e S3 privado. A leitura opcional por inteligência artificial não muda as regras. O Minuta Certa ajuda a decidir com evidências, não no escuro.', '#governanca', 100);

  await page.locator('#reset').click();
  await page.reload();
  await status('Aguarda tabelionato');
  assert.equal(await page.locator('#messages li').count(), 2);
  assert(await page.locator('[data-step="6"]').isDisabled());
  for (let i = 0; i < 6; i++) await next();
  await status('V2 aguarda aprovação');

  if (!process.argv.includes('--video-only')) await exportPitch(page);
  assert.deepEqual(errors, []);
  console.log('Navegador: prazo, arquivos e mensagens em novas abas, progresso após recarga e Voltar, reinício, baixa e averbação verificados.');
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
