import subprocess,sys,os,pathlib
p=str(pathlib.Path(__file__).resolve().parents[2])
os.chdir(p)
args=[]
for a in sys.argv[1:]:
 if a.startswith('@'):
  s=pathlib.Path(a[1:]).read_text('utf8')
  s=s.replace(p.replace(chr(92),chr(92)*2)+chr(92)*2,'').replace(p+chr(92),'')
  pathlib.Path(a[1:]).write_bytes(s.encode('utf8'))
 args.append(a.replace(p+chr(92),''))
sys.exit(subprocess.call(['gcc',*args]))
