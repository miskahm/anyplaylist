import {readFileSync,writeFileSync} from 'node:fs'
const file=(name,encoding='utf8')=>readFileSync('dist/'+name,encoding)
const css=file('app.css').replace(/url\("?([^")]*woff2)"?\)/g,(_,name)=>'url(data:font/woff2;base64,'+file(name,'base64')+')')
const html=file('index.html').replace('<link rel="stylesheet" href="/app.css"><script defer src="/app.js"></script>',()=>'<style>'+css+'</style>').replace('</body>',()=>'<script>'+file('app.js').replace(/<\/script/gi,'<\\/script')+'</script></body>').replaceAll('/mark.svg','data:image/svg+xml;base64,'+file('mark.svg','base64'))
writeFileSync('AnyPlaylist.html',html)
