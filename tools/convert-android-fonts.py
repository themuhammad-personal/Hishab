from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.merge import Merger
from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / 'src/type'
dest = root / 'android/app/src/main/res/font'
dest.mkdir(parents=True, exist_ok=True)

for name in ('hind-siliguri-4', 'hind-siliguri-5', 'hind-siliguri-8', 'hind-siliguri-9', 'hadi-rounded-27', 'fn-kothakoli-24', 'cormorant-garamond-18', 'cormorant-garamond-19', 'tiro-bangla-1', 'noto-serif-bengali-17'):
    font = TTFont(source / (name + '.woff2'))
    font.flavor = None
    font.save(dest / (name.replace('-', '_') + '.ttf'))

for latin, bengali, output in [('hind_siliguri_4', 'hind_siliguri_5', 'hind_regular'), ('hind_siliguri_8', 'hind_siliguri_9', 'hind_semibold')]:
    font = Merger().merge([str(dest / (latin + '.ttf')), str(dest / (bengali + '.ttf'))])
    font.save(dest / (output + '.ttf'))

materials = root / 'android/app/src/main/assets/materials'
for p in materials.glob('*.avif'):
    try:
        Image.open(p).convert('RGB').save(p.with_suffix('.webp'), quality=90)
        p.unlink()
    except Exception as error:
        print('Texture needs API 31 decoder:', p.name, error)
print('Original WOFF2 outlines converted and Latin/Bengali Hind subsets merged offline.')