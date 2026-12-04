s=open('shell.html').read()
js='\n'.join(open(f).read() for f in ('vector.js','engine.js','presets.js','presets_gen.js','presets_gen_ok.js','export.js','tools.js','app.js'))
open('index.html','w').write(s.replace('/*ENGINE*/',js))
