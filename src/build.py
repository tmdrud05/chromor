s=open('shell.html').read()
js='\n'.join(open(f).read() for f in ('vector.js','engine.js','presets.js','presets_gen.js','presets_gen_names.js','presets_gen_ok.js','export.js','tools.js','app.js'))
out=s.replace('/*ENGINE*/',js)
open('index.html','w').write(out)
open('../index.html','w').write(out)  # repo root copy for GitHub Pages
