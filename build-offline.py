"""Bundle the game-only preview into a file that runs without a local server."""
from pathlib import Path
import re
base=Path(__file__).resolve().parents[1]
modules=['wave-prompts','game-content','game-engine','tv-view','game-store','game-ui']
def namespace(name): return 'M_'+name.replace('-','_')
parts=[]
for name in modules:
    src=(base/'js'/f'{name}.js').read_text()
    exports=re.findall(r'^export (?:async )?(?:const|function|class) (\w+)',src,re.M)
    for group in re.findall(r'^export \{([^}]+)\};',src,re.M):
        exports.extend(x.strip() for x in group.split(','))
    def imp(m):
        names=m[1].replace(' as ',': ')
        return f'const {{{names}}}={namespace(m[2])};'
    src=re.sub(r"^import \{([^}]+)\} from '\./([^']+?)\.js\?v=party3';",imp,src,flags=re.M)
    src=re.sub(r'^export \{[^}]+\};\s*','',src,flags=re.M)
    src=re.sub(r'^export ','',src,flags=re.M)
    assert not re.search(r'^import |^export ',src,re.M)
    parts.append(f'const {namespace(name)}=(()=>{{\n{src}\nreturn {{{",".join(exports)}}};\n}})();')
js='\n'.join(parts)+'\nnew M_game_ui.PartyUI(document.getElementById("partyRoot"),{localOnly:true});'
css=(base/'css/games.css').read_text()
html=(base/'party-test.html').read_text()
html=html.replace('<link rel="stylesheet" href="css/games.css?v=party3">','<style>'+css+'</style>')
html=html.replace('<link rel="stylesheet" href="css/tv.css?v=party3">','<style>'+(base/'css/tv.css').read_text()+'</style>')
html=re.sub(r'<script type="module">.*?</script>',lambda m:'<script>\n'+js.replace('</script','<\\/script')+'\n</script>',html,flags=re.S)
(base/'party-test-offline.html').write_text(html)
