#!/bin/zsh
# Rebuilds the box skin and the ball light-up mask from skin.js.
cd "${0:A:h}"
T=$(mktemp -d)
python3 - "$T" <<'P'
import base64,re,sys,shutil
s=open('chosen-lockup.svg').read(); inner=re.search(r'<svg[^>]*>(.*)</svg>',s,re.S).group(1).replace('fill="black"','fill="currentColor"')
b=base64.b64encode(open('box-base.png','rb').read()).decode()
open(sys.argv[1]+'/skin.html','w').write('<!doctype html><meta charset=utf-8><style>*{margin:0}body{width:4096px;height:4096px;overflow:hidden;position:relative;isolation:isolate}#art,#board{position:absolute;inset:0;width:4096px;height:4096px}#board{mix-blend-mode:multiply}</style><img id=base hidden src="data:image/png;base64,'+b+'"><svg id=art viewBox="0 0 1024 1024"></svg><canvas id=board width=4096 height=4096></canvas><script>window.CHOSEN='+repr(inner)+'</script><script src=skin.js></script>')
shutil.copy('skin.js',sys.argv[1])
P
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
shot(){ "$CH" --headless=new --user-data-dir=$T/p --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=1 --virtual-time-budget=8000 --window-size=4096,4096 --screenshot="$2" "$1" 2>/dev/null; }
shot "file://$T/skin.html" $T/skin.png
shot "file://$T/skin.html?map=glow" $T/glow.png
python3 - "$T" <<'P'
import sys
from PIL import Image
t=sys.argv[1]
Image.open(t+'/skin.png').convert('RGB').resize((3072,3072),Image.LANCZOS).save('../skin.webp',quality=84,method=6)
Image.open(t+'/glow.png').convert('RGB').resize((1024,1024),Image.NEAREST).save('../glow.png',optimize=True)
P
