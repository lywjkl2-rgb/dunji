import {readFileSync,writeFileSync} from 'node:fs';
const read = name => readFileSync(name,'utf8');
const script = ['engine','extras','game'].map(name => {
  const code = read('src/'+name+'.js').replace(/^export /gm,'').replace(/^import .*$/gm,'');
  if (name === 'extras') return 'const {renderGuide, renderCalc, newCalc, calcActions} = (()=>{\n'+code+'\nreturn {renderGuide, renderCalc, newCalc, calcActions};})();';
  return code;
}).join('\n');
const html = read('index.html').replace(/^<link .*$/gm,'')
  .replace('</head>',()=>'<style>'+read('style.css')+'</style></head>')
  .replace(/<script .*<\/script>/,()=>'<script type="module">'+script+'</script>');
writeFileSync('dunji.html',html);
