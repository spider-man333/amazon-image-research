"""Resume the fixed Chrome for Testing distribution. Never run downloaded files here."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
from pathlib import Path
import subprocess
import zipfile

DIR = Path(__file__).resolve().parent / 'data/chrome-package'
URL = 'https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.112/win64/chrome-win64.zip'
SIZE = 218390088
TAG = '9fcd394d2e4147afc71af13152cd37a9'
STEP = 4*1024*1024


def part(bounds):
    start, end = bounds
    target = DIR / f'part-{start}'
    if not target.exists() or target.stat().st_size != end-start:
        subprocess.run(['curl','-fsS','--max-time','160','--retry','2','--header',f'If-Match: "{TAG}"',
                        '-r',f'{start}-{end-1}',URL,'-o',str(target)],check=True)
    if target.stat().st_size != end-start:
        raise ValueError('Incomplete download')
    return target


def prepare():
    DIR.mkdir(parents=True,exist_ok=True)
    package = DIR/'chrome.zip'
    start = package.stat().st_size if package.exists() else 0
    chunks = [(i,min(i+STEP,SIZE)) for i in range(start,SIZE,STEP)]
    with ThreadPoolExecutor(max_workers=10) as pool, package.open('ab') as out:
        for path in pool.map(part,chunks):
            out.write(path.read_bytes())
            out.flush()
            path.unlink()
    with package.open('rb') as fp:
        if package.stat().st_size != SIZE or hashlib.file_digest(fp,'md5').hexdigest() != TAG:
            raise ValueError('Chrome package checksum mismatch')
    with zipfile.ZipFile(package) as z:
        if not all(n.startswith('chrome-win64/') and not any(v in n for v in (':','..','\\')) for n in z.namelist()):
            raise ValueError('Invalid paths')
        if not (DIR/'chrome-win64').exists():
            z.extractall(DIR)
    print('Verified package; executable present:',(DIR/'chrome-win64/chrome.exe').is_file())


if __name__=='__main__':
    prepare()
