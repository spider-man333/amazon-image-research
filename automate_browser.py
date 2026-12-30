"""Launch the project-owned browser profile with both extensions loaded."""
import subprocess
from pathlib import Path
root=Path(__file__).resolve().parent
chrome=root/'data/chrome-package/chrome-win64/chrome.exe'
if not chrome.exists():
    raise SystemExit('独立浏览器未下载完成。')
profile=root/'data/browser-profile'; profile.mkdir(parents=True,exist_ok=True)
args=[str(chrome),f'--user-data-dir={profile}',f'--load-extension={root/"bridge"},{root/"data/seller-package/extension"}', '--no-first-run','--no-default-browser-check','--disable-features=Translate','--disable-popup-blocking','http://127.0.0.1:18765']
print('Launching dedicated browser:', chrome)
subprocess.Popen(args, cwd=str(root), creationflags=getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0))
